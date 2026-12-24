"use client";
// /slides/buttons (docs/07 § 132): the Show buttons. Each button gets a
// name, a colour and a short list of steps it does in order.
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveMacrosAction } from "../live-actions";
import {
	ACTION_KIND_LABEL,
	ACTION_KINDS,
	type ActionKind,
	DEFAULT_MACROS,
	describeAction,
	GO_TARGET_LABEL,
	GO_TARGETS,
	type GoTarget,
	MACRO_COLOR_LABEL,
	MACRO_COLORS,
	MAX_ACTIONS,
	MAX_MACROS,
	type Macro,
	type MacroAction,
	type MacroColor,
} from "../macros";
import { newId, type ScreenSetup } from "../screens";
import { MACRO_BG } from "./operator-show";

const select = "h-11 w-full rounded-xl border bg-background px-3 text-sm";

function starter(kind: ActionKind, setups: ScreenSetup[]): MacroAction {
	switch (kind) {
		case "screen":
			return { do: "screen", mode: "logo" };
		case "clearAll":
			return { do: "clearAll" };
		case "loop":
			return { do: "loop" };
		case "countdown":
			return { do: "countdown", minutes: null };
		case "goto":
			return { do: "goto", target: "firstSong" };
		case "setup":
			return { do: "setup", setupId: setups[0]?.id ?? "normal" };
		case "message":
			return { do: "message", text: "Welcome to Heart City" };
		case "stage":
			return { do: "stage", text: "Repeat the chorus" };
		case "timer":
			return { do: "timer", minutes: 35 };
	}
}

function ActionFields({
	a,
	setups,
	onChange,
	disabled,
}: {
	a: MacroAction;
	setups: ScreenSetup[];
	onChange: (a: MacroAction) => void;
	disabled: boolean;
}) {
	if (a.do === "screen")
		return (
			<select
				className={select}
				value={a.mode}
				disabled={disabled}
				aria-label="What the screen shows"
				onChange={(e) =>
					onChange({
						do: "screen",
						mode: e.target.value as "logo" | "black" | "clear",
					})
				}
			>
				<option value="logo">The logo</option>
				<option value="black">Black</option>
				<option value="clear">Background only (words off)</option>
			</select>
		);
	if (a.do === "countdown")
		return (
			<select
				className={select}
				value={a.minutes == null ? "" : String(a.minutes)}
				disabled={disabled}
				aria-label="How long"
				onChange={(e) =>
					onChange({
						do: "countdown",
						minutes: e.target.value ? Number(e.target.value) : null,
					})
				}
			>
				<option value="">To the service start time</option>
				{[1, 2, 3, 5, 10, 15].map((m) => (
					<option key={m} value={m}>
						{m} minute{m === 1 ? "" : "s"}
					</option>
				))}
			</select>
		);
	if (a.do === "goto")
		return (
			<select
				className={select}
				value={a.target}
				disabled={disabled}
				aria-label="Where to go"
				onChange={(e) =>
					onChange({ do: "goto", target: e.target.value as GoTarget })
				}
			>
				{GO_TARGETS.map((t) => (
					<option key={t} value={t}>
						{GO_TARGET_LABEL[t]}
					</option>
				))}
			</select>
		);
	if (a.do === "setup")
		return (
			<select
				className={select}
				value={a.setupId}
				disabled={disabled}
				aria-label="Which screen setup"
				onChange={(e) => onChange({ do: "setup", setupId: e.target.value })}
			>
				{setups.map((s) => (
					<option key={s.id} value={s.id}>
						{s.name}
					</option>
				))}
			</select>
		);
	if (a.do === "message" || a.do === "stage")
		return (
			<Input
				value={a.text}
				maxLength={120}
				disabled={disabled}
				aria-label="Message"
				onChange={(e) => onChange({ do: a.do, text: e.target.value })}
			/>
		);
	if (a.do === "timer")
		return (
			<select
				className={select}
				value={String(a.minutes)}
				disabled={disabled}
				aria-label="Minutes"
				onChange={(e) =>
					onChange({ do: "timer", minutes: Number(e.target.value) })
				}
			>
				{[20, 25, 30, 35, 40, 45, 50, 60].map((m) => (
					<option key={m} value={m}>
						{m} minutes
					</option>
				))}
			</select>
		);
	return null;
}

export function MacrosEditor({
	initial,
	setups,
	canEdit,
}: {
	initial: Macro[];
	setups: ScreenSetup[];
	canEdit: boolean;
}) {
	const [macros, setMacros] = useState<Macro[]>(initial);
	const [adding, setAdding] = useState<Record<string, ActionKind>>({});
	const [saved, setSaved] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [pending, start] = useTransition();
	const setupName = (id: string) =>
		setups.find((s) => s.id === id)?.name ?? null;
	const edit = (id: string, fn: (m: Macro) => Macro) => {
		setSaved(null);
		setError(null);
		setMacros((l) => l.map((m) => (m.id === id ? fn(m) : m)));
	};
	const moveMacro = (i: number, by: -1 | 1) => {
		setSaved(null);
		setMacros((l) => {
			const j = i + by;
			if (j < 0 || j >= l.length) return l;
			const n = [...l];
			[n[i], n[j]] = [n[j], n[i]];
			return n;
		});
	};
	const save = (list = macros) =>
		start(async () => {
			const r = await saveMacrosAction(list);
			if (r.ok) {
				setMacros(r.data.macros);
				setSaved("Buttons saved. Open Present again to use them.");
			} else setError(r.error.message);
		});

	return (
		<div className="flex flex-col gap-4">
			{macros.length === 0 ? (
				<p className="rounded-3xl border bg-card p-5 text-muted-foreground">
					No buttons. Add one, or start again with the starter set.
				</p>
			) : null}
			{macros.map((m, i) => (
				<section
					key={m.id}
					aria-label={m.name}
					className="flex flex-col gap-3 rounded-3xl border bg-card p-4"
				>
					<div className="flex flex-wrap items-end gap-3">
						<span
							className={`flex min-h-14 min-w-36 items-center rounded-2xl px-4 font-bold ${MACRO_BG[m.color]}`}
						>
							{m.name || "Button"}
						</span>
						<label
							htmlFor={`name-${m.id}`}
							className="flex min-w-40 flex-1 flex-col gap-1 text-sm"
						>
							Name
							<Input
								id={`name-${m.id}`}
								value={m.name}
								maxLength={30}
								disabled={!canEdit}
								onChange={(e) =>
									edit(m.id, (x) => ({ ...x, name: e.target.value }))
								}
							/>
						</label>
						<label className="flex w-40 flex-col gap-1 text-sm">
							Colour
							<select
								className={select}
								value={m.color}
								disabled={!canEdit}
								onChange={(e) =>
									edit(m.id, (x) => ({
										...x,
										color: e.target.value as MacroColor,
									}))
								}
							>
								{MACRO_COLORS.map((c) => (
									<option key={c} value={c}>
										{MACRO_COLOR_LABEL[c]}
									</option>
								))}
							</select>
						</label>
						{canEdit ? (
							<div className="flex gap-1">
								<Button
									type="button"
									variant="outline"
									disabled={i === 0}
									onClick={() => moveMacro(i, -1)}
									aria-label={`Move ${m.name} up`}
								>
									<ArrowUp className="size-4" aria-hidden="true" />
								</Button>
								<Button
									type="button"
									variant="outline"
									disabled={i === macros.length - 1}
									onClick={() => moveMacro(i, 1)}
									aria-label={`Move ${m.name} down`}
								>
									<ArrowDown className="size-4" aria-hidden="true" />
								</Button>
								<Button
									type="button"
									variant="outline"
									onClick={() => {
										setSaved(null);
										setMacros((l) => l.filter((x) => x.id !== m.id));
									}}
									aria-label={`Remove ${m.name}`}
								>
									<Trash2 className="size-4" aria-hidden="true" />
								</Button>
							</div>
						) : null}
					</div>
					<ol className="flex flex-col gap-2">
						{m.actions.map((a, ai) => (
							<li
								// biome-ignore lint/suspicious/noArrayIndexKey: steps have no ids
								key={ai}
								className="grid items-center gap-2 rounded-2xl bg-muted/50 p-2 sm:grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)_auto]"
							>
								<span className="text-center font-bold text-muted-foreground">
									{ai + 1}
								</span>
								<span className="text-sm">{describeAction(a, setupName)}</span>
								<ActionFields
									a={a}
									setups={setups}
									disabled={!canEdit}
									onChange={(na) =>
										edit(m.id, (x) => ({
											...x,
											actions: x.actions.map((y, yi) => (yi === ai ? na : y)),
										}))
									}
								/>
								{canEdit ? (
									<Button
										type="button"
										variant="ghost"
										onClick={() =>
											edit(m.id, (x) => ({
												...x,
												actions: x.actions.filter((_, yi) => yi !== ai),
											}))
										}
										aria-label="Remove this step"
									>
										<X className="size-4" aria-hidden="true" />
									</Button>
								) : null}
							</li>
						))}
					</ol>
					{canEdit && m.actions.length < MAX_ACTIONS ? (
						<div className="flex flex-wrap items-end gap-2">
							<label className="flex min-w-56 flex-1 flex-col gap-1 text-sm">
								Add a step
								<select
									className={select}
									value={adding[m.id] ?? "screen"}
									onChange={(e) =>
										setAdding((x) => ({
											...x,
											[m.id]: e.target.value as ActionKind,
										}))
									}
								>
									{ACTION_KINDS.map((k) => (
										<option key={k} value={k}>
											{ACTION_KIND_LABEL[k]}
										</option>
									))}
								</select>
							</label>
							<Button
								type="button"
								variant="outline"
								onClick={() =>
									edit(m.id, (x) => ({
										...x,
										actions: [
											...x.actions,
											starter(adding[m.id] ?? "screen", setups),
										],
									}))
								}
							>
								<Plus className="size-4" aria-hidden="true" />
								Add step
							</Button>
						</div>
					) : null}
				</section>
			))}
			{canEdit ? (
				<div className="sticky bottom-4 flex flex-wrap items-center gap-3 rounded-3xl border bg-card p-3 shadow-lg">
					{macros.length < MAX_MACROS ? (
						<Button
							type="button"
							variant="outline"
							onClick={() => {
								setSaved(null);
								setMacros((l) => [
									...l,
									{
										id: newId(
											"button",
											l.map((x) => x.id),
										),
										name: "New button",
										color: "teal",
										actions: [],
									},
								]);
							}}
						>
							<Plus className="size-4" aria-hidden="true" />
							Add a button
						</Button>
					) : null}
					<Button type="button" onClick={() => save()} disabled={pending}>
						{pending ? "Saving…" : "Save buttons"}
					</Button>
					<Button
						type="button"
						variant="ghost"
						onClick={() => setMacros(DEFAULT_MACROS)}
					>
						Start again with the starter set
					</Button>
					{saved ? (
						<p role="status" className="text-sm">
							{saved}
						</p>
					) : null}
					{error ? (
						<p role="alert" className="text-hc-coral text-sm">
							{error}
						</p>
					) : null}
				</div>
			) : null}
		</div>
	);
}
