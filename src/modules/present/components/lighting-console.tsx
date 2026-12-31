"use client";

// Production → Lighting console (docs/07 § 162). Big look buttons (tap →
// fade), a slider + colour per light, master, Blackout. Changes go straight to
// the DMX box (dmx.ts); the live levels are kept on this computer so a page
// reload doesn't drop the lights mid-service.

import {
	Lightbulb,
	Plug,
	PlugZap,
	Save,
	Settings2,
	Trash2,
	Unplug,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pillLink } from "@/components/big-tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	buildFrame,
	cleanLevel,
	DRIVER_LABEL,
	DRIVERS,
	type Driver,
	type Fixture,
	groupFixtures,
	hasColour,
	type Level,
	type LightingSettings,
	type Look,
	mixLevels,
	newId,
	SWATCHES,
} from "../lighting";
import { saveLightLooksAction } from "../lighting-actions";
import { useDmx } from "./dmx";

const LIVE_KEY = "hc-lighting-live";

type Live = {
	levels: Record<string, Level>;
	master: number;
	blackout: boolean;
	lookId: string | null;
};

function loadLive(): Live | null {
	try {
		const raw = localStorage.getItem(LIVE_KEY);
		return raw ? (JSON.parse(raw) as Live) : null;
	} catch {
		return null;
	}
}

function glow(level: Level | undefined, f: Fixture): string {
	if (!level || level.i === 0) return "transparent";
	const c = hasColour(f.kind) ? level.c : "#ffd6a0";
	return `color-mix(in srgb, ${c} ${Math.max(15, level.i)}%, transparent)`;
}

export function LightingConsole({
	initial,
	canEdit,
}: {
	initial: LightingSettings;
	canEdit: boolean;
}) {
	const { fixtures } = initial;
	const [looks, setLooks] = useState<Look[]>(initial.looks);
	const [levels, setLevels] = useState<Record<string, Level>>({});
	const [master, setMaster] = useState(100);
	const [blackout, setBlackout] = useState(false);
	const [lookId, setLookId] = useState<string | null>(null);
	const [changed, setChanged] = useState(false);
	const [fade, setFade] = useState<{ lookId: string; t: number } | null>(null);
	const [msg, setMsg] = useState<string | null>(null);
	const [newName, setNewName] = useState("");
	const [saving, setSaving] = useState(false);
	const anim = useRef<number | null>(null);

	// Live state survives a reload on this computer.
	useEffect(() => {
		const l = loadLive();
		if (!l) return;
		setLevels(l.levels ?? {});
		setMaster(typeof l.master === "number" ? l.master : 100);
		setBlackout(!!l.blackout);
		setLookId(l.lookId ?? null);
	}, []);
	useEffect(() => {
		try {
			localStorage.setItem(
				LIVE_KEY,
				JSON.stringify({ levels, master, blackout, lookId }),
			);
		} catch {}
	}, [levels, master, blackout, lookId]);

	const frameRef = useRef<Uint8Array>(buildFrame(fixtures, {}, 100));
	frameRef.current = useMemo(
		() => buildFrame(fixtures, levels, master, blackout),
		[fixtures, levels, master, blackout],
	);
	const dmx = useDmx(() => frameRef.current);

	const goLook = useCallback(
		(look: Look, instant = false) => {
			if (anim.current) cancelAnimationFrame(anim.current);
			const from = levels;
			const to = look.levels;
			setLookId(look.id);
			setChanged(false);
			setBlackout(false);
			const ms = instant ? 0 : look.fade * 1000;
			if (ms <= 0) {
				setLevels(mixLevels(fixtures, from, to, 1));
				setFade(null);
				return;
			}
			const t0 = performance.now();
			const step = (now: number) => {
				const t = Math.min(1, (now - t0) / ms);
				setLevels(mixLevels(fixtures, from, to, t));
				setFade({ lookId: look.id, t });
				if (t < 1) anim.current = requestAnimationFrame(step);
				else {
					anim.current = null;
					setFade(null);
				}
			};
			anim.current = requestAnimationFrame(step);
		},
		[fixtures, levels],
	);

	// Keys: 1–9 fire looks, B = blackout.
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const el = e.target as HTMLElement | null;
			if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
			if (e.key === "b" || e.key === "B") {
				setBlackout((b) => !b);
				e.preventDefault();
				return;
			}
			const n = Number(e.key);
			if (n >= 1 && n <= 9 && looks[n - 1]) {
				goLook(looks[n - 1], e.shiftKey);
				e.preventDefault();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [goLook, looks]);

	function setLevel(id: string, patch: Partial<Level>) {
		if (anim.current) cancelAnimationFrame(anim.current);
		setFade(null);
		setLevels((ls) => ({
			...ls,
			[id]: { i: ls[id]?.i ?? 0, c: ls[id]?.c ?? "#ffffff", ...patch },
		}));
		setChanged(true);
	}

	async function saveLooks(next: Look[], note: string) {
		setSaving(true);
		const r = await saveLightLooksAction(next);
		setSaving(false);
		if (r.ok) {
			setLooks(r.data.looks);
			setMsg(note);
		} else setMsg(r.error.message);
	}

	function snapshot(): Record<string, Level> {
		const out: Record<string, Level> = {};
		for (const f of fixtures) {
			const l = levels[f.id];
			if (l && (l.i > 0 || l.ax != null)) out[f.id] = cleanLevel(l);
		}
		return out;
	}

	const current = looks.find((l) => l.id === lookId) ?? null;
	const groups = groupFixtures(fixtures);

	if (fixtures.length === 0) {
		return (
			<div className="flex flex-col items-start gap-3 rounded-3xl border border-dashed p-8">
				<Lightbulb className="size-8 text-hc-accent" aria-hidden="true" />
				<p className="font-bold font-heading text-xl">No lights set up yet</p>
				<p className="text-muted-foreground">
					Add each light with its DMX address (the number set on the light),
					then come back here to build looks.
				</p>
				{canEdit ? (
					<Button asChild>
						<Link href="/production/lighting/setup">
							<Settings2 className="size-4" aria-hidden="true" />
							Set up lights
						</Link>
					</Button>
				) : (
					<p className="text-sm">Ask someone with Production edit access.</p>
				)}
			</div>
		);
	}

	return (
		<div className="flex flex-col gap-5">
			{/* Box + master + blackout */}
			<section className="flex flex-wrap items-center gap-3 rounded-3xl bg-hc-deep p-4 text-white">
				<span
					className={`inline-flex items-center gap-2 rounded-full px-3 py-2 font-semibold text-sm ${dmx.state === "on" ? "bg-hc-teal" : dmx.state === "error" ? "bg-hc-coral" : "bg-white/10"}`}
					role="status"
				>
					{dmx.state === "on" ? (
						<PlugZap className="size-4" aria-hidden="true" />
					) : (
						<Plug className="size-4" aria-hidden="true" />
					)}
					{dmx.state === "on"
						? "Lights connected"
						: dmx.state === "connecting"
							? "Connecting…"
							: dmx.state === "unsupported"
								? "Preview only"
								: dmx.state === "error"
									? "Not connected"
									: "Box not connected"}
				</span>
				{dmx.state === "on" ? (
					<Button
						variant="outline"
						className="border-white/30 bg-transparent text-white hover:bg-white/10"
						onClick={() => void dmx.disconnect()}
					>
						<Unplug className="size-4" aria-hidden="true" />
						Disconnect
					</Button>
				) : dmx.state !== "unsupported" ? (
					<Button onClick={() => void dmx.connect()}>
						<Plug className="size-4" aria-hidden="true" />
						Connect DMX box
					</Button>
				) : null}
				<label className="flex items-center gap-2 text-sm">
					<span className="sr-only">Kind of box</span>
					<select
						value={dmx.driver}
						onChange={(e) => dmx.setDriver(e.target.value as Driver)}
						className="h-11 rounded-full border border-white/30 bg-transparent px-3 text-white"
					>
						{DRIVERS.map((d) => (
							<option key={d} value={d} className="text-black">
								{DRIVER_LABEL[d]}
							</option>
						))}
					</select>
				</label>
				<div className="ml-auto flex flex-wrap items-center gap-3">
					<label className="flex items-center gap-2 font-semibold text-sm">
						Master
						<input
							type="range"
							min={0}
							max={100}
							value={master}
							onChange={(e) => setMaster(Number(e.target.value))}
							className="w-36 accent-hc-teal"
						/>
						<span className="w-10 tabular-nums">{master}%</span>
					</label>
					<Button
						onClick={() => setBlackout((b) => !b)}
						className={
							blackout
								? "bg-hc-coral text-white hover:bg-hc-coral/90"
								: "bg-white text-hc-deep hover:bg-white/90"
						}
						aria-pressed={blackout}
					>
						{blackout ? "Blackout ON — tap to bring back" : "Blackout (B)"}
					</Button>
				</div>
				{dmx.error ? (
					<p className="w-full text-sm text-white/80">{dmx.error}</p>
				) : null}
				{dmx.state === "unsupported" ? (
					<p className="w-full text-sm text-white/80">
						This browser can't talk to a DMX box. On the Sunday computer, open
						this page in Chrome or Edge. Here you can still set up and save
						looks.
					</p>
				) : null}
			</section>

			{msg ? (
				<p role="status" className="rounded-2xl bg-hc-teal/10 px-4 py-3">
					{msg}
				</p>
			) : null}

			{/* Looks */}
			<section className="flex flex-col gap-3">
				<div className="flex flex-wrap items-baseline justify-between gap-2">
					<h2 className="font-bold font-heading text-xl">Looks</h2>
					<p className="text-muted-foreground text-sm">
						Tap to fade in · keys 1–9 · Shift = instant
					</p>
				</div>
				{looks.length === 0 ? (
					<p className="rounded-3xl border border-dashed p-6 text-muted-foreground">
						No looks yet. Set the lights below the way you want them, then save
						it as a look.
					</p>
				) : (
					<ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
						{looks.map((l, i) => {
							const on = l.id === lookId && !blackout;
							const t = fade?.lookId === l.id ? fade.t : null;
							return (
								<li key={l.id}>
									<button
										type="button"
										onClick={(e) => goLook(l, e.shiftKey)}
										className={`relative flex min-h-24 w-full flex-col justify-between overflow-hidden rounded-3xl border-2 p-4 text-left transition ${on ? "border-hc-deep ring-4 ring-hc-teal/40 dark:border-white" : "border-transparent"}`}
										style={{
											background: `linear-gradient(135deg, ${l.color}, color-mix(in srgb, ${l.color} 55%, #0b2e36))`,
										}}
									>
										<span className="font-bold font-heading text-lg text-white drop-shadow">
											{l.name}
										</span>
										<span className="text-sm text-white/85">
											{i < 9 ? `${i + 1} · ` : ""}
											{l.fade}s fade
											{on && changed ? " · changed" : ""}
										</span>
										{t !== null ? (
											<span
												className="absolute bottom-0 left-0 h-1.5 bg-white"
												style={{ width: `${t * 100}%` }}
											/>
										) : null}
									</button>
								</li>
							);
						})}
					</ul>
				)}
			</section>

			{/* Save */}
			{canEdit ? (
				<section className="flex flex-wrap items-end gap-2 rounded-3xl border bg-card p-4">
					<label
						htmlFor="new-look-name"
						className="flex min-w-0 flex-1 flex-col gap-1 text-sm"
					>
						<span className="font-semibold">
							Save what's showing as a new look
						</span>
						<Input
							id="new-look-name"
							value={newName}
							onChange={(e) => setNewName(e.target.value)}
							placeholder="e.g. Worship — blue"
							maxLength={40}
						/>
					</label>
					<Button
						disabled={saving || !newName.trim() || looks.length >= 60}
						onClick={() => {
							const look: Look = {
								id: newId("look"),
								name: newName.trim(),
								color: dominant(snapshot(), fixtures),
								fade: 2,
								levels: snapshot(),
							};
							setNewName("");
							setLookId(look.id);
							setChanged(false);
							void saveLooks([...looks, look], `Saved “${look.name}”.`);
						}}
					>
						<Save className="size-4" aria-hidden="true" />
						Save new look
					</Button>
					{current ? (
						<>
							<Button
								variant="outline"
								disabled={saving}
								onClick={() => {
									setChanged(false);
									void saveLooks(
										looks.map((l) =>
											l.id === current.id ? { ...l, levels: snapshot() } : l,
										),
										`Updated “${current.name}”.`,
									);
								}}
							>
								Update “{current.name}”
							</Button>
							<LookOptions
								look={current}
								onChange={(patch) =>
									void saveLooks(
										looks.map((l) =>
											l.id === current.id ? { ...l, ...patch } : l,
										),
										"Saved.",
									)
								}
								onMove={(dir) => {
									const i = looks.findIndex((l) => l.id === current.id);
									const j = i + dir;
									if (j < 0 || j >= looks.length) return;
									const next = [...looks];
									[next[i], next[j]] = [next[j], next[i]];
									void saveLooks(next, "Moved.");
								}}
								onDelete={() => {
									setLookId(null);
									void saveLooks(
										looks.filter((l) => l.id !== current.id),
										`Deleted “${current.name}”.`,
									);
								}}
							/>
						</>
					) : null}
				</section>
			) : null}

			{/* Faders */}
			<section className="flex flex-col gap-4">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<h2 className="font-bold font-heading text-xl">Lights</h2>
					<div className="flex flex-wrap gap-2">
						<button
							type="button"
							className={pillLink}
							onClick={() => {
								const all: Record<string, Level> = {};
								for (const f of fixtures)
									all[f.id] = { i: 100, c: levels[f.id]?.c ?? "#ffd6a0" };
								setLevels(all);
								setChanged(true);
							}}
						>
							All on
						</button>
						<button
							type="button"
							className={pillLink}
							onClick={() => {
								setLevels({});
								setLookId(null);
								setChanged(false);
							}}
						>
							All off
						</button>
						{canEdit ? (
							<Link href="/production/lighting/setup" className={pillLink}>
								<Settings2 className="size-4" aria-hidden="true" />
								Set up lights
							</Link>
						) : null}
					</div>
				</div>
				{groups.map((g) => (
					<div key={g.group || "_"} className="flex flex-col gap-2">
						{groups.length > 1 ? (
							<h3 className="font-semibold text-muted-foreground">
								{g.group || "Other lights"}
							</h3>
						) : null}
						<ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
							{g.fixtures.map((f) => {
								const l = levels[f.id];
								const i = l?.i ?? 0;
								return (
									<li
										key={f.id}
										className="flex flex-col gap-3 rounded-3xl border bg-card p-4"
									>
										<div className="flex items-center gap-3">
											<span
												className="size-10 shrink-0 rounded-full border"
												style={{
													background: glow(l, f),
													boxShadow:
														i > 0 ? `0 0 18px ${glow(l, f)}` : undefined,
												}}
												aria-hidden="true"
											/>
											<div className="min-w-0 flex-1">
												<p className="break-words font-semibold leading-tight">
													{f.name}
												</p>
												<p className="text-muted-foreground text-xs">
													Channel {f.address}
												</p>
											</div>
											<span className="w-12 text-right font-bold tabular-nums">
												{Math.round(i)}%
											</span>
										</div>
										<input
											type="range"
											min={0}
											max={100}
											value={Math.round(i)}
											onChange={(e) =>
												setLevel(f.id, { i: Number(e.target.value) })
											}
											aria-label={`${f.name} brightness`}
											className="h-8 w-full accent-hc-teal"
										/>
										{hasColour(f.kind) ? (
											<div className="flex flex-wrap items-center gap-1.5">
												{SWATCHES.map((s) => (
													<button
														key={s.c}
														type="button"
														title={s.name}
														aria-label={`${f.name}: ${s.name}`}
														onClick={() =>
															setLevel(f.id, { c: s.c, i: i || 100 })
														}
														className={`size-8 rounded-full border ${l?.c === s.c ? "ring-2 ring-hc-deep ring-offset-2 dark:ring-white" : ""}`}
														style={{ background: s.c }}
													/>
												))}
												<input
													type="color"
													value={l?.c ?? "#ffffff"}
													onChange={(e) =>
														setLevel(f.id, { c: e.target.value, i: i || 100 })
													}
													aria-label={`${f.name}: pick any colour`}
													className="h-8 w-10 cursor-pointer rounded-lg border bg-transparent"
												/>
											</div>
										) : null}
									</li>
								);
							})}
						</ul>
					</div>
				))}
			</section>
		</div>
	);
}

/** Button colour for a new look: the brightest colour light's colour. */
function dominant(levels: Record<string, Level>, fixtures: Fixture[]): string {
	let best: Level | null = null;
	for (const f of fixtures) {
		const l = levels[f.id];
		if (!l || !hasColour(f.kind)) continue;
		if (!best || l.i > best.i) best = l;
	}
	return best?.c ?? "#f5b841";
}

function LookOptions({
	look,
	onChange,
	onMove,
	onDelete,
}: {
	look: Look;
	onChange: (patch: Partial<Look>) => void;
	onMove: (dir: -1 | 1) => void;
	onDelete: () => void;
}) {
	const [sure, setSure] = useState(false);
	const colourTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	return (
		<details className="w-full">
			<summary className="cursor-pointer font-semibold text-sm">
				“{look.name}” options
			</summary>
			<div className="mt-3 flex flex-wrap items-end gap-3">
				<label htmlFor="look-name" className="flex flex-col gap-1 text-sm">
					Name
					<Input
						id="look-name"
						defaultValue={look.name}
						maxLength={40}
						onBlur={(e) => {
							const v = e.target.value.trim();
							if (v && v !== look.name) onChange({ name: v });
						}}
					/>
				</label>
				<label htmlFor="look-fade" className="flex flex-col gap-1 text-sm">
					Fade (seconds)
					<Input
						id="look-fade"
						type="number"
						min={0}
						max={30}
						step={0.5}
						defaultValue={look.fade}
						className="w-28"
						onBlur={(e) => {
							const v = Number(e.target.value);
							if (Number.isFinite(v) && v !== look.fade)
								onChange({ fade: Math.max(0, Math.min(30, v)) });
						}}
					/>
				</label>
				<label className="flex flex-col gap-1 text-sm">
					Button colour
					<input
						type="color"
						defaultValue={look.color}
						onChange={(e) => {
							const color = e.target.value;
							if (colourTimer.current) clearTimeout(colourTimer.current);
							colourTimer.current = setTimeout(() => onChange({ color }), 600);
						}}
						className="h-11 w-16 cursor-pointer rounded-xl border bg-transparent"
					/>
				</label>
				<button type="button" className={pillLink} onClick={() => onMove(-1)}>
					Move earlier
				</button>
				<button type="button" className={pillLink} onClick={() => onMove(1)}>
					Move later
				</button>
				{sure ? (
					<Button
						className="bg-hc-coral text-white hover:bg-hc-coral/90"
						onClick={onDelete}
					>
						<Trash2 className="size-4" aria-hidden="true" />
						Yes, delete
					</Button>
				) : (
					<Button variant="outline" onClick={() => setSure(true)}>
						<Trash2 className="size-4" aria-hidden="true" />
						Delete look
					</Button>
				)}
			</div>
		</details>
	);
}
