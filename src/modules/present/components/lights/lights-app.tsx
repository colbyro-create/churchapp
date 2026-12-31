"use client";

// HC Lights (docs/07 § 163): the simple lighting program. The room picture is
// the main screen — tap a light or a group, then pick a colour, brightness
// and a move. Moving lights get the aim picture: drag a dot, the lights
// follow. Looks run along the bottom with GO; Haze and House are always one
// slider away. Talks to the USB DMX box through dmx.ts (Chrome / Edge).

import {
	ArrowLeft,
	Check,
	Move,
	Plug,
	PlugZap,
	Save,
	Settings2,
	Unplug,
	X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HcMark } from "@/components/brand/hc-mark";
import {
	AIM_MODE_LABEL,
	AIM_MODES,
	type AimMode,
	aimOf,
	anyMoving,
	buildFrame,
	cleanLevel,
	DRIVER_LABEL,
	DRIVERS,
	type Driver,
	EFFECT_LABEL,
	EFFECTS,
	type Effect,
	type Fixture,
	hasColour,
	heartCityRoom,
	isMover,
	type Level,
	type LightingSettings,
	type Look,
	liveLevels,
	mixLevels,
	moveAims,
	newId,
	type Spot,
	SWATCHES,
	starterFixtures,
} from "../../lighting";
import {
	saveLightFixturesAction,
	saveLightLooksAction,
	saveLightSpotsAction,
} from "../../lighting-actions";
import { useDmx } from "../dmx";
import { AimPad } from "./aim-pad";
import { RoomMap } from "./room-map";

const LIVE_KEY = "hc-lighting-live";
const MORE_COLOURS = ["#2fd38a", "#ff4fb0", "#5f6bff", "#00e5ff"];

type Sel =
	| { kind: "all" }
	| { kind: "group"; g: string }
	| { kind: "one"; id: string };

export type LightPlan = { id: string; title: string; when: string };
export type LightPlanItem = { id: string; title: string; type: string };

const btn =
	"inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 font-semibold text-sm transition-colors";
const ghost = `${btn} border border-white/15 bg-white/5 hover:bg-white/10`;

export function LightsApp({
	initial,
	canEdit,
	plans,
	planId,
	items,
}: {
	initial: LightingSettings;
	canEdit: boolean;
	plans: LightPlan[];
	planId: string | null;
	items: LightPlanItem[];
}) {
	const [fixtures, setFixtures] = useState<Fixture[]>(initial.fixtures);
	const [saved, setSaved] = useState<Fixture[]>(initial.fixtures);
	const [looks, setLooks] = useState<Look[]>(initial.looks);
	const [spots, setSpots] = useState<Spot[]>(initial.spots);
	const [levels, setLevels] = useState<Record<string, Level>>({});
	const [master, setMaster] = useState(100);
	const [blackout, setBlackout] = useState(false);
	const [lookId, setLookId] = useState<string | null>(null);
	const [sel, setSel] = useState<Sel | null>(null);
	const [edit, setEdit] = useState(false);
	const [placing, setPlacing] = useState<string | null>(null);
	const [mode, setMode] = useState<AimMode>("together");
	const [now, setNow] = useState(0);
	const [fade, setFade] = useState<{ lookId: string; t: number } | null>(null);
	const [msg, setMsg] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [naming, setNaming] = useState<"look" | "spot" | null>(null);
	const [name, setName] = useState("");
	const [spotEdit, setSpotEdit] = useState(false);
	const anim = useRef<number | null>(null);

	// Live state survives a reload on this computer (shared with the console).
	useEffect(() => {
		try {
			const raw = localStorage.getItem(LIVE_KEY);
			if (!raw) return;
			const l = JSON.parse(raw);
			setLevels(l.levels ?? {});
			if (typeof l.master === "number") setMaster(l.master);
			setBlackout(!!l.blackout);
			setLookId(l.lookId ?? null);
		} catch {}
	}, []);
	useEffect(() => {
		try {
			localStorage.setItem(
				LIVE_KEY,
				JSON.stringify({ levels, master, blackout, lookId }),
			);
		} catch {}
	}, [levels, master, blackout, lookId]);

	// The DMX box asks for a frame on its own clock; moves are worked out then.
	const state = useRef({ fixtures, levels, master, blackout });
	state.current = { fixtures, levels, master, blackout };
	const dmx = useDmx(() => {
		const s = state.current;
		return buildFrame(
			s.fixtures,
			liveLevels(s.fixtures, s.levels, performance.now()),
			s.master,
			s.blackout,
		);
	});

	// Redraw the picture ~30 times a second while something is moving.
	const moving = anyMoving(levels);
	useEffect(() => {
		if (!moving) return;
		let raf = 0;
		let last = 0;
		const tick = (t: number) => {
			if (t - last > 33) {
				last = t;
				setNow(t);
			}
			raf = requestAnimationFrame(tick);
		};
		raf = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(raf);
	}, [moving]);
	const live = useMemo(
		() => (moving ? liveLevels(fixtures, levels, now) : levels),
		[moving, fixtures, levels, now],
	);
	const shown = blackout
		? Object.fromEntries(
				Object.entries(live).map(([k, v]) => [
					k,
					fixtures.find((f) => f.id === k)?.kind === "haze"
						? v
						: { ...v, i: 0 },
				]),
			)
		: live;

	const groups = useMemo(() => {
		const map = new Map<string, number>();
		for (const f of fixtures) {
			if (!f.group) continue;
			map.set(f.group, (map.get(f.group) ?? 0) + 1);
		}
		return [...map.entries()];
	}, [fixtures]);

	const chosen: Fixture[] = useMemo(() => {
		if (!sel) return [];
		if (sel.kind === "all") return fixtures.filter((f) => f.kind !== "haze");
		if (sel.kind === "group") return fixtures.filter((f) => f.group === sel.g);
		return fixtures.filter((f) => f.id === sel.id);
	}, [sel, fixtures]);
	const chosenIds = useMemo(() => new Set(chosen.map((f) => f.id)), [chosen]);
	const movers = useMemo(
		() =>
			chosen
				.filter((f) => isMover(f.kind))
				.sort((a, b) => (a.x ?? 0) - (b.x ?? 0)),
		[chosen],
	);
	const first = chosen[0] ? levels[chosen[0].id] : undefined;

	const stopFade = useCallback(() => {
		if (anim.current) cancelAnimationFrame(anim.current);
		anim.current = null;
		setFade(null);
	}, []);

	function patch(ids: string[], p: Partial<Level>) {
		stopFade();
		setLevels((ls) => {
			const next = { ...ls };
			for (const id of ids) {
				const cur = ls[id] ?? { i: 0, c: "#ffffff" };
				const lv = { ...cur, ...p };
				// Picking a colour or a move on a light that's off turns it on.
				if (p.i == null && cur.i === 0 && (p.c || p.fx)) lv.i = 100;
				next[id] = lv;
			}
			return next;
		});
	}

	function aim(id: string, ax: number, ay: number) {
		const aims: Record<string, { ax: number; ay: number }> = {};
		for (const f of movers) aims[f.id] = aimOf(f, levels[f.id]);
		const next = moveAims(mode, movers, aims, id, { ax, ay });
		stopFade();
		setLevels((ls) => {
			const out = { ...ls };
			for (const [fid, a] of Object.entries(next)) {
				out[fid] = { ...(ls[fid] ?? { i: 100, c: "#ffffff" }), ...a };
			}
			return out;
		});
	}

	const goLook = useCallback(
		(look: Look, instant = false) => {
			stopFade();
			const from = levels;
			const to = look.levels;
			setLookId(look.id);
			setBlackout(false);
			const ms = instant ? 0 : look.fade * 1000;
			if (ms <= 0) {
				setLevels(mixLevels(fixtures, from, to, 1));
				return;
			}
			const t0 = performance.now();
			const step = (t: number) => {
				const k = Math.min(1, (t - t0) / ms);
				setLevels(mixLevels(fixtures, from, to, k));
				setFade({ lookId: look.id, t: k });
				if (k < 1) anim.current = requestAnimationFrame(step);
				else {
					anim.current = null;
					setFade(null);
				}
			};
			anim.current = requestAnimationFrame(step);
		},
		[fixtures, levels, stopFade],
	);

	const idx = looks.findIndex((l) => l.id === lookId);
	const nextLook = looks.length ? looks[(idx + 1) % looks.length] : null;

	// Keys: Space = GO, B = blackout, 1–9 = looks, Esc = let go of the pick.
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const el = e.target as HTMLElement | null;
			if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
			if (e.key === "b" || e.key === "B") {
				setBlackout((b) => !b);
				e.preventDefault();
			} else if (e.key === " " && nextLook) {
				goLook(nextLook, e.shiftKey);
				e.preventDefault();
			} else if (e.key === "Escape") {
				setSel(null);
			} else {
				const n = Number(e.key);
				if (n >= 1 && n <= 9 && looks[n - 1]) {
					goLook(looks[n - 1], e.shiftKey);
					e.preventDefault();
				}
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [goLook, looks, nextLook]);

	async function saveFixtures(list: Fixture[], note: string) {
		setBusy(true);
		const r = await saveLightFixturesAction(list);
		setBusy(false);
		if (!r.ok) return setMsg(r.error.message);
		setFixtures(r.data.fixtures);
		setSaved(r.data.fixtures);
		setLooks(r.data.looks);
		setSpots(r.data.spots);
		setMsg(note);
		return true;
	}

	async function saveName() {
		const n = name.trim();
		if (!n) return;
		setBusy(true);
		if (naming === "look") {
			const lv: Record<string, Level> = {};
			for (const f of fixtures) {
				const l = levels[f.id];
				if (l && (l.i > 0 || l.ax != null)) lv[f.id] = cleanLevel(l);
			}
			const look: Look = {
				id: newId("look"),
				name: n,
				color: "#0197b2",
				fade: 2,
				levels: lv,
			};
			const r = await saveLightLooksAction([...looks, look]);
			if (r.ok) {
				setLooks(r.data.looks);
				setLookId(look.id);
				setMsg(`Saved the look "${n}".`);
			} else setMsg(r.error.message);
		} else if (naming === "spot") {
			const aims: Spot["aims"] = {};
			for (const f of movers) aims[f.id] = aimOf(f, levels[f.id]);
			const r = await saveLightSpotsAction([
				...spots,
				{ id: newId("spot"), name: n, aims },
			]);
			if (r.ok) {
				setSpots(r.data.spots);
				setMsg(`Saved the spot "${n}".`);
			} else setMsg(r.error.message);
		}
		setBusy(false);
		setNaming(null);
		setName("");
	}

	async function removeSpot(id: string) {
		const r = await saveLightSpotsAction(spots.filter((s) => s.id !== id));
		if (r.ok) setSpots(r.data.spots);
		else setMsg(r.error.message);
	}

	function applySpot(s: Spot) {
		stopFade();
		setLevels((ls) => {
			const out = { ...ls };
			for (const [id, a] of Object.entries(s.aims)) {
				out[id] = { ...(ls[id] ?? { i: 100, c: "#ffffff" }), ...a };
			}
			return out;
		});
	}

	const haze = fixtures.filter((f) => f.kind === "haze");
	const house = fixtures.filter((f) => f.group.toLowerCase() === "house");
	const sliderOf = (list: Fixture[]) =>
		list.length ? Math.round(levels[list[0].id]?.i ?? 0) : 0;
	const unplaced = fixtures.filter((f) => f.x == null || f.y == null);
	const layoutChanged = JSON.stringify(fixtures) !== JSON.stringify(saved);

	function startingSpots() {
		const room = new Map(heartCityRoom().map((s) => [s.name.toLowerCase(), s]));
		setFixtures((list) =>
			list.map((f) => {
				const s = room.get(f.name.toLowerCase());
				return s && f.x == null ? { ...f, x: s.x, y: s.y } : f;
			}),
		);
	}

	const title =
		sel?.kind === "all"
			? "Everything"
			: sel?.kind === "group"
				? sel.g
				: (chosen[0]?.name ?? "");

	return (
		<div className="flex h-dvh flex-col overflow-hidden bg-[#071c22] text-[#e8f3f5]">
			{/* Top bar */}
			<header className="flex flex-wrap items-center gap-2 border-[#12343d] border-b px-4 py-2">
				<HcMark className="h-7 w-auto text-[#0197B2]" title="" />
				<h1 className="mr-2 font-extrabold text-lg">
					HC <span className="text-[#0197B2]">Lights</span>
				</h1>
				<span
					role="status"
					className={`${btn} ${dmx.state === "on" ? "bg-[#016E82]" : dmx.state === "error" ? "bg-[#F26B4F]" : "bg-white/10"}`}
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
								? "Preview only (use Chrome or Edge)"
								: "Not connected"}
				</span>
				{dmx.state === "on" ? (
					<button
						type="button"
						className={ghost}
						onClick={() => void dmx.disconnect()}
					>
						<Unplug className="size-4" aria-hidden="true" />
						Disconnect
					</button>
				) : dmx.state !== "unsupported" ? (
					<>
						<button
							type="button"
							className={`${btn} bg-[#0197B2] text-white hover:bg-[#016E82]`}
							onClick={() => void dmx.connect()}
						>
							<Plug className="size-4" aria-hidden="true" />
							Connect
						</button>
						<label className="sr-only" htmlFor="hc-driver">
							Kind of DMX box
						</label>
						<select
							id="hc-driver"
							value={dmx.driver}
							onChange={(e) => dmx.setDriver(e.target.value as Driver)}
							className="h-11 max-w-36 rounded-full border border-white/15 bg-transparent px-3 text-sm"
						>
							{DRIVERS.map((d) => (
								<option key={d} value={d} className="text-black">
									{DRIVER_LABEL[d]}
								</option>
							))}
						</select>
					</>
				) : null}
				<span className="flex-1" />
				<label
					className="flex items-center gap-2 font-semibold text-sm"
					htmlFor="hc-master"
				>
					Master
					<input
						id="hc-master"
						type="range"
						min={0}
						max={100}
						value={master}
						onChange={(e) => setMaster(Number(e.target.value))}
						className="w-24 accent-[#0197B2]"
					/>
					<span className="w-10 tabular-nums">{master}%</span>
				</label>
				{canEdit ? (
					<>
						<button
							type="button"
							className={ghost}
							onClick={() => setNaming(naming === "look" ? null : "look")}
						>
							<Save className="size-4" aria-hidden="true" />
							Save look
						</button>
						<button
							type="button"
							className={edit ? `${btn} bg-[#F5B841] text-[#0B2E36]` : ghost}
							onClick={() => {
								setEdit((v) => !v);
								setPlacing(null);
							}}
							aria-pressed={edit}
						>
							<Move className="size-4" aria-hidden="true" />
							{edit ? "Editing layout" : "Edit layout"}
						</button>
						<Link href="/production/lighting/setup" className={ghost}>
							<Settings2 className="size-4" aria-hidden="true" />
							Setup
						</Link>
					</>
				) : null}
				<Link href="/production" className={ghost}>
					<ArrowLeft className="size-4" aria-hidden="true" />
					<span className="sr-only">Back to the </span>Leader app
				</Link>
			</header>

			{naming === "look" ? (
				<NameBar
					label="Name this look"
					value={name}
					onChange={setName}
					onSave={saveName}
					onCancel={() => setNaming(null)}
					busy={busy}
				/>
			) : null}
			{msg ? (
				<p
					role="status"
					className="flex items-center gap-3 bg-[#016E82] px-4 py-2 text-sm"
				>
					<span className="flex-1">{msg}</span>
					<button type="button" onClick={() => setMsg(null)} aria-label="Close">
						<X className="size-4" />
					</button>
				</p>
			) : null}
			{dmx.error ? (
				<p className="bg-[#F26B4F] px-4 py-2 text-sm">{dmx.error}</p>
			) : null}

			<div className="flex min-h-0 flex-1">
				{/* Plans on the left */}
				<aside className="hidden w-64 shrink-0 flex-col gap-2 overflow-y-auto border-[#12343d] border-r p-3 lg:flex">
					{plans.length === 0 ? (
						<p className="p-2 text-sm text-white/60">No services coming up.</p>
					) : null}
					{plans.map((p) => (
						<Link
							key={p.id}
							href={`/lights?plan=${p.id}`}
							className={`rounded-2xl px-3 py-2 ${p.id === planId ? "bg-[#0B2E36] ring-1 ring-[#0197B2]" : "hover:bg-white/5"}`}
						>
							<span className="block font-bold">{p.title}</span>
							<span className="block text-white/60 text-xs">{p.when}</span>
						</Link>
					))}
					{planId ? (
						<>
							<h2 className="mt-2 px-1 font-semibold text-white/60 text-xs">
								Order of service
							</h2>
							<ol className="flex flex-col gap-1">
								{items.map((it) =>
									it.type === "header" ? (
										<li
											key={it.id}
											className="px-2 pt-2 font-bold text-[#9fd3dd] text-xs"
										>
											{it.title}
										</li>
									) : (
										<li key={it.id} className="rounded-xl px-2 py-1.5 text-sm">
											{it.title}
										</li>
									),
								)}
							</ol>
							<p className="mt-2 px-1 text-white/50 text-xs">
								Song scenes from the plan's Lights tab will show here.
							</p>
						</>
					) : null}
				</aside>

				{/* The room */}
				<main className="relative flex min-w-0 flex-1 flex-col">
					<div className="flex flex-wrap gap-2 px-4 pt-3">
						<Chip
							on={sel?.kind === "all"}
							onClick={() => setSel({ kind: "all" })}
						>
							Everything <small className="opacity-70">{fixtures.length}</small>
						</Chip>
						{groups.map(([g, n]) => (
							<Chip
								key={g}
								on={sel?.kind === "group" && sel.g === g}
								onClick={() => setSel({ kind: "group", g })}
							>
								{g} <small className="opacity-70">{n}</small>
							</Chip>
						))}
					</div>
					{edit ? (
						<div className="mx-4 mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-[#F5B841] px-4 py-2 text-[#0B2E36] text-sm">
							<span className="flex-1 font-semibold">
								Drag lights to where they hang.
								{unplaced.length
									? " Lights not on the picture yet: tap one, then tap where it goes."
									: ""}
							</span>
							{unplaced.length ? (
								<button
									type="button"
									className={`${btn} bg-[#0B2E36] text-white`}
									onClick={startingSpots}
								>
									Use Heart City spots
								</button>
							) : null}
							<button
								type="button"
								className={`${btn} bg-white`}
								onClick={() => {
									setFixtures(saved);
									setEdit(false);
								}}
							>
								Cancel
							</button>
							<button
								type="button"
								disabled={!layoutChanged || busy}
								className={`${btn} bg-[#0B2E36] text-white disabled:opacity-40`}
								onClick={async () => {
									if (await saveFixtures(fixtures, "Layout saved."))
										setEdit(false);
								}}
							>
								<Check className="size-4" aria-hidden="true" />
								Save layout
							</button>
							{unplaced.length ? (
								<div className="flex w-full flex-wrap gap-2 pt-1">
									{unplaced.map((f) => (
										<button
											key={f.id}
											type="button"
											onClick={() => setPlacing(f.id)}
											className={`${btn} min-h-9 ${placing === f.id ? "bg-[#0B2E36] text-white" : "bg-white/70"}`}
										>
											{f.name}
										</button>
									))}
								</div>
							) : null}
						</div>
					) : null}
					<div className="relative min-h-0 flex-1 p-3">
						{fixtures.length === 0 ? (
							<Empty
								canEdit={canEdit}
								busy={busy}
								onStart={() =>
									void saveFixtures(
										starterFixtures(),
										"Added Heart City's lights. Check each light's model and address in Set up lights.",
									)
								}
							/>
						) : (
							<RoomMap
								fixtures={fixtures}
								live={shown}
								selected={chosenIds}
								onPick={(id) => setSel({ kind: "one", id })}
								edit={edit}
								placing={placing}
								onMove={(id, x, y) => {
									setFixtures((list) =>
										list.map((f) => (f.id === id ? { ...f, x, y } : f)),
									);
									if (placing === id) setPlacing(null);
								}}
							/>
						)}
						{!edit &&
						fixtures.length > 0 &&
						unplaced.length === fixtures.length ? (
							<p className="absolute inset-x-6 top-6 rounded-2xl bg-[#0B2E36] p-4 text-sm">
								None of the lights are on the picture yet.
								{canEdit ? " Tap Edit layout, then Use Heart City spots." : ""}
							</p>
						) : null}
					</div>
				</main>

				{/* Light card */}
				<aside className="hidden w-[380px] shrink-0 overflow-y-auto p-3 md:block">
					{chosen.length === 0 ? (
						<div className="rounded-3xl border border-white/10 border-dashed p-6 text-white/70">
							<p className="font-bold text-white">Tap a light or a group</p>
							<p className="mt-1 text-sm">
								Then pick a colour, slide the brightness or choose a move.
								Moving lights get a picture of the room: drag a dot and they
								follow.
							</p>
						</div>
					) : (
						<div className="flex flex-col gap-4 rounded-3xl bg-[#F8FBFB] p-5 text-[#0B2E36]">
							<div>
								<h2 className="font-extrabold text-lg">
									{title}
									{chosen.length > 1 ? ` · ${chosen.length} lights` : ""}
								</h2>
								<p className="text-[#4b6168] text-sm">
									{chosen.length > 1
										? "Changes go to all of them. Tap one light to change just that one."
										: chosen[0].kind === "haze"
											? "How much haze to make."
											: "Tap a colour, slide the brightness, pick a move."}
								</p>
							</div>
							{chosen.some((f) => hasColour(f.kind)) ? (
								<div className="grid grid-cols-6 gap-2">
									{[...SWATCHES.map((s) => s.c), ...MORE_COLOURS].map((c) => (
										<button
											key={c}
											type="button"
											aria-label={`Colour ${c}`}
											onClick={() =>
												patch(
													chosen
														.filter((f) => hasColour(f.kind))
														.map((f) => f.id),
													{ c },
												)
											}
											className={`h-10 rounded-xl border border-black/10 ${first?.c === c ? "ring-2 ring-[#0B2E36] ring-offset-2" : ""}`}
											style={{ background: c }}
										/>
									))}
								</div>
							) : null}
							<label
								className="flex items-center gap-3 font-bold"
								htmlFor="hc-bright"
							>
								{chosen[0].kind === "haze" && chosen.length === 1
									? "Haze"
									: "Brightness"}
								<input
									id="hc-bright"
									type="range"
									min={0}
									max={100}
									value={Math.round(first?.i ?? 0)}
									onChange={(e) =>
										patch(
											chosen.map((f) => f.id),
											{ i: Number(e.target.value) },
										)
									}
									className="flex-1 accent-[#0197B2]"
								/>
								<span className="w-11 text-right tabular-nums">
									{Math.round(first?.i ?? 0)}%
								</span>
							</label>
							{chosen.some((f) => f.kind !== "haze") ? (
								<>
									<div className="grid grid-cols-5 gap-1.5">
										{EFFECTS.map((fx) => {
											const on = (first?.fx ?? "solid") === fx;
											return (
												<button
													key={fx}
													type="button"
													onClick={() =>
														patch(
															chosen
																.filter((f) => f.kind !== "haze")
																.map((f) => f.id),
															{ fx: fx as Effect, sp: first?.sp ?? 50 },
														)
													}
													aria-pressed={on}
													className={`min-h-11 rounded-xl font-bold text-xs ${on ? "bg-[#0B2E36] text-white" : "bg-[#e8eef0]"}`}
												>
													{EFFECT_LABEL[fx]}
												</button>
											);
										})}
									</div>
									{first?.fx && first.fx !== "solid" ? (
										<label
											className="flex items-center gap-3 font-bold"
											htmlFor="hc-speed"
										>
											Speed
											<input
												id="hc-speed"
												type="range"
												min={0}
												max={100}
												value={first.sp ?? 50}
												onChange={(e) =>
													patch(
														chosen.map((f) => f.id),
														{ sp: Number(e.target.value) },
													)
												}
												className="flex-1 accent-[#0197B2]"
											/>
											<span className="w-11 text-right text-sm">
												{(first.sp ?? 50) < 34
													? "Slow"
													: (first.sp ?? 50) < 67
														? "Medium"
														: "Fast"}
											</span>
										</label>
									) : null}
								</>
							) : null}
							{movers.length ? (
								<div className="flex flex-col gap-3">
									<h3 className="font-bold">Where they point</h3>
									<AimPad movers={movers} levels={levels} onAim={aim} />
									{movers.length > 1 ? (
										<div className="grid grid-cols-3 gap-1.5">
											{AIM_MODES.map((m) => (
												<button
													key={m}
													type="button"
													onClick={() => setMode(m)}
													aria-pressed={mode === m}
													className={`min-h-11 rounded-xl font-bold text-sm ${mode === m ? "bg-[#0B2E36] text-white" : "bg-[#e8eef0]"}`}
												>
													{AIM_MODE_LABEL[m]}
												</button>
											))}
										</div>
									) : null}
									<div className="flex items-center justify-between">
										<h3 className="font-bold">Saved spots</h3>
										{canEdit && spots.length ? (
											<button
												type="button"
												className="font-semibold text-[#016E82] text-sm"
												onClick={() => setSpotEdit((v) => !v)}
											>
												{spotEdit ? "Done" : "Remove spots"}
											</button>
										) : null}
									</div>
									<div className="flex flex-wrap gap-1.5">
										{spots.map((s) =>
											spotEdit ? (
												<button
													key={s.id}
													type="button"
													onClick={() => void removeSpot(s.id)}
													className="inline-flex min-h-10 items-center gap-1 rounded-full bg-[#F26B4F] px-3 font-bold text-sm text-white"
												>
													<X className="size-3.5" aria-hidden="true" />
													{s.name}
												</button>
											) : (
												<button
													key={s.id}
													type="button"
													onClick={() => applySpot(s)}
													className="min-h-10 rounded-full bg-[#e8eef0] px-3 font-bold text-sm hover:bg-[#d8e3e6]"
												>
													{s.name}
												</button>
											),
										)}
										{canEdit && !spotEdit ? (
											<button
												type="button"
												onClick={() => setNaming("spot")}
												className="min-h-10 rounded-full border-2 border-[#9fbcc3] border-dashed px-3 font-bold text-[#016E82] text-sm"
											>
												+ Save spot
											</button>
										) : null}
										{spots.length === 0 && !canEdit ? (
											<p className="text-[#4b6168] text-sm">
												No saved spots yet.
											</p>
										) : null}
									</div>
									{naming === "spot" ? (
										<NameBar
											light
											label="Name this spot"
											value={name}
											onChange={setName}
											onSave={saveName}
											onCancel={() => setNaming(null)}
											busy={busy}
										/>
									) : null}
									<p className="text-[#4b6168] text-xs">
										Until each moving light is taught the room, the dots are
										close but not exact.
									</p>
								</div>
							) : null}
							<button
								type="button"
								className="min-h-11 rounded-full bg-[#e8eef0] font-bold text-sm"
								onClick={() =>
									patch(
										chosen.map((f) => f.id),
										{ i: 0 },
									)
								}
							>
								Turn {chosen.length > 1 ? "these" : "this"} off
							</button>
						</div>
					)}
				</aside>
			</div>

			{/* Bottom: blackout, looks, haze, house, GO */}
			<footer className="flex items-stretch gap-2 border-[#12343d] border-t p-3">
				<button
					type="button"
					onClick={() => setBlackout((b) => !b)}
					aria-pressed={blackout}
					className={`w-28 shrink-0 rounded-2xl font-extrabold ${blackout ? "bg-white text-[#F26B4F]" : "bg-[#F26B4F] text-white"}`}
				>
					{blackout ? "Bring back" : "Blackout"}
				</button>
				<div className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
					{looks.length === 0 ? (
						<p className="flex items-center px-3 text-sm text-white/60">
							No looks yet. Set the lights, then Save look.
						</p>
					) : null}
					{looks.map((l, i) => {
						const on = l.id === lookId && !blackout;
						const t = fade?.lookId === l.id ? fade.t : null;
						return (
							<button
								key={l.id}
								type="button"
								onClick={(e) => goLook(l, e.shiftKey)}
								className={`relative flex h-20 w-40 shrink-0 flex-col justify-between overflow-hidden rounded-2xl p-3 text-left font-extrabold text-white ${on ? "ring-3 ring-white" : ""}`}
								style={{ background: l.color }}
							>
								<span className="truncate">{l.name}</span>
								<span className="font-semibold text-white/80 text-xs">
									{i < 9 ? `Key ${i + 1} · ` : ""}
									{l.fade}s fade
								</span>
								{t != null ? (
									<span
										className="absolute bottom-0 left-0 h-1 bg-white"
										style={{ width: `${t * 100}%` }}
									/>
								) : null}
							</button>
						);
					})}
				</div>
				{haze.length ? (
					<Slider
						label="Haze"
						value={sliderOf(haze)}
						onChange={(v) =>
							patch(
								haze.map((f) => f.id),
								{ i: v },
							)
						}
					/>
				) : null}
				{house.length ? (
					<Slider
						label="House"
						value={sliderOf(house)}
						onChange={(v) =>
							patch(
								house.map((f) => f.id),
								{ i: v, c: "#ffffff" },
							)
						}
					/>
				) : null}
				<button
					type="button"
					disabled={!nextLook}
					onClick={(e) => nextLook && goLook(nextLook, e.shiftKey)}
					className="flex w-40 shrink-0 flex-col items-center justify-center rounded-2xl bg-[#2fd38a] font-black text-[#04141a] text-2xl disabled:opacity-40"
				>
					GO ▶
					<span className="max-w-36 truncate font-bold text-xs">
						{nextLook ? `Next: ${nextLook.name}` : "Save a look first"}
					</span>
				</button>
			</footer>
		</div>
	);
}

function Chip({
	on,
	onClick,
	children,
}: {
	on: boolean;
	onClick: () => void;
	children: React.ReactNode;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			aria-pressed={on}
			className={`min-h-10 rounded-full border px-4 font-bold text-sm ${on ? "border-[#0197B2] bg-[#0197B2] text-white" : "border-[#1d4651] bg-[#0b2e36] hover:bg-[#123c47]"}`}
		>
			{children}
		</button>
	);
}

function Slider({
	label,
	value,
	onChange,
}: {
	label: string;
	value: number;
	onChange: (v: number) => void;
}) {
	const id = `hc-${label.toLowerCase()}`;
	return (
		<label
			htmlFor={id}
			className="flex w-40 shrink-0 flex-col justify-between rounded-2xl border border-[#1d4651] bg-[#0b2e36] p-3 font-extrabold"
		>
			<span className="flex justify-between">
				{label}
				<span className="font-semibold text-[#9fd3dd] text-sm tabular-nums">
					{value}%
				</span>
			</span>
			<input
				id={id}
				type="range"
				min={0}
				max={100}
				value={value}
				onChange={(e) => onChange(Number(e.target.value))}
				className="w-full accent-[#9fd3dd]"
			/>
		</label>
	);
}

function NameBar({
	label,
	value,
	onChange,
	onSave,
	onCancel,
	busy,
	light = false,
}: {
	label: string;
	value: string;
	onChange: (v: string) => void;
	onSave: () => void;
	onCancel: () => void;
	busy: boolean;
	light?: boolean;
}) {
	return (
		<form
			onSubmit={(e) => {
				e.preventDefault();
				onSave();
			}}
			className={`flex flex-wrap items-center gap-2 ${light ? "" : "bg-[#0B2E36] px-4 py-2"}`}
		>
			<label htmlFor="hc-name" className="sr-only">
				{label}
			</label>
			<input
				id="hc-name"
				value={value}
				onChange={(e) => onChange(e.target.value)}
				placeholder={label}
				maxLength={30}
				className={`h-11 min-w-0 flex-1 rounded-full border px-4 ${light ? "border-[#9fbcc3] bg-white" : "border-white/20 bg-transparent"}`}
			/>
			<button
				type="submit"
				disabled={busy || !value.trim()}
				className={`${btn} bg-[#0197B2] text-white disabled:opacity-40`}
			>
				Save
			</button>
			<button
				type="button"
				onClick={onCancel}
				className={`${btn} ${light ? "bg-[#e8eef0]" : "bg-white/10"}`}
			>
				Cancel
			</button>
		</form>
	);
}

function Empty({
	canEdit,
	busy,
	onStart,
}: {
	canEdit: boolean;
	busy: boolean;
	onStart: () => void;
}) {
	return (
		<div className="mx-auto mt-10 flex max-w-lg flex-col items-start gap-3 rounded-3xl border border-white/15 border-dashed p-8">
			<p className="font-extrabold text-xl">No lights set up yet</p>
			{canEdit ? (
				<>
					<p className="text-white/70">
						Start with Heart City's room: every light from the old program, in
						its spot. Then check each light's model and address in Set up
						lights.
					</p>
					<button
						type="button"
						disabled={busy}
						onClick={onStart}
						className={`${btn} bg-[#0197B2] text-white`}
					>
						Start with the Heart City room
					</button>
					<Link href="/production/lighting/setup" className={ghost}>
						Or set up lights by hand
					</Link>
				</>
			) : (
				<p className="text-white/70">
					Ask someone with Production edit access to set up the lights.
				</p>
			)}
		</div>
	);
}
