"use client";
// /slides/tracks (docs/07 § 133): how the multitracks computer's MIDI cues
// move the slides. Listen + Learn work right here, so a cue can be tested
// by pressing play on the tracks computer.
import { AudioLines, Ear, Plus, Trash2 } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { saveMidiAction } from "../live-actions";
import type { Macro } from "../macros";
import {
	DEFAULT_MIDI,
	describeMidi,
	describeMidiAction,
	MAX_MIDI_RULES,
	MIDI_ACTION_KINDS,
	type MidiAction,
	type MidiMsg,
	type MidiRule,
	type MidiSettings,
	midiAction,
	PART_CUE_LABEL,
	PART_CUES,
	type PartCue,
} from "../midi";
import { useMidi } from "./midi";

const select = "h-11 w-full rounded-xl border bg-background px-3 text-sm";

function starter(kind: MidiAction["do"], macros: Macro[]): MidiAction {
	switch (kind) {
		case "part":
			return { do: "part", key: "C" };
		case "verse":
			return { do: "verse", n: 1 };
		case "song":
			return { do: "song", n: 1 };
		case "screen":
			return { do: "screen", mode: "clear" };
		case "macro":
			return macros[0] ? { do: "macro", id: macros[0].id } : { do: "next" };
		case "prev":
			return { do: "prev" };
		case "clearAll":
			return { do: "clearAll" };
		default:
			return { do: "next" };
	}
}

function ActionFields({
	a,
	macros,
	onChange,
	disabled,
}: {
	a: MidiAction;
	macros: Macro[];
	onChange: (a: MidiAction) => void;
	disabled: boolean;
}) {
	if (a.do === "part")
		return (
			<select
				className={select}
				value={a.key}
				disabled={disabled}
				aria-label="Which part"
				onChange={(e) =>
					onChange({ do: "part", key: e.target.value as PartCue })
				}
			>
				{PART_CUES.map((k) => (
					<option key={k} value={k}>
						{PART_CUE_LABEL[k]}
					</option>
				))}
			</select>
		);
	if (a.do === "verse" || a.do === "song")
		return (
			<select
				className={select}
				value={a.n}
				disabled={disabled}
				aria-label={a.do === "verse" ? "Which verse" : "Which song"}
				onChange={(e) => onChange({ do: a.do, n: Number(e.target.value) })}
			>
				{Array.from({ length: a.do === "verse" ? 9 : 12 }, (_, i) => i + 1).map(
					(n) => (
						<option key={n} value={n}>
							{a.do === "verse" ? "Verse" : "Song"} {n}
						</option>
					),
				)}
			</select>
		);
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
						mode: e.target.value as "clear" | "logo" | "black",
					})
				}
			>
				<option value="clear">Words off (background only)</option>
				<option value="logo">The logo</option>
				<option value="black">Black</option>
			</select>
		);
	if (a.do === "macro")
		return (
			<select
				className={select}
				value={a.id}
				disabled={disabled}
				aria-label="Which Show button"
				onChange={(e) => onChange({ do: "macro", id: e.target.value })}
			>
				{macros.map((m) => (
					<option key={m.id} value={m.id}>
						{m.name}
					</option>
				))}
			</select>
		);
	return null;
}

export function TracksEditor({
	initial,
	macros,
	canEdit,
}: {
	initial: MidiSettings;
	macros: Macro[];
	canEdit: boolean;
}) {
	const [s, setS] = useState<MidiSettings>(initial);
	const [learning, setLearning] = useState<number | "new" | null>(null);
	const [heard, setHeard] = useState<string | null>(null);
	const [saved, setSaved] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [pending, start] = useTransition();
	const disabled = !canEdit;

	const change = (fn: (x: MidiSettings) => MidiSettings) => {
		setSaved(null);
		setS(fn);
	};
	const setRule = (i: number, fn: (r: MidiRule) => MidiRule) =>
		change((x) => ({
			...x,
			rules: x.rules.map((r, j) => (j === i ? fn(r) : r)),
		}));

	// Latest state for the MIDI callback.
	const live = useRef({ s, learning, macros });
	live.current = { s, learning, macros };
	const onMidi = (m: MidiMsg) => {
		const { s: cur, learning: learn, macros: mac } = live.current;
		if (learn !== null) {
			if (m.kind === "pc") {
				setHeard(
					`${describeMidi(m)} — program changes already pick the song. Send a note instead.`,
				);
				return;
			}
			const when = { kind: m.kind, num: m.num } as const;
			setSaved(null);
			setS((x) => {
				const others = x.rules.filter(
					(r, j) =>
						!(r.when.kind === when.kind && r.when.num === when.num) ||
						j === learn,
				);
				if (learn === "new")
					return {
						...x,
						rules: [...others, { when, action: { do: "next" } }],
					};
				const target = x.rules[learn];
				return {
					...x,
					rules: others.map((r) => (r === target ? { ...r, when } : r)),
				};
			});
			setHeard(`Learned ${describeMidi(m)}.`);
			setLearning(null);
			return;
		}
		const a = midiAction(cur, m);
		setHeard(
			a
				? `${describeMidi(m)} on channel ${m.ch} → ${describeMidiAction(a, (id) => mac.find((x) => x.id === id)?.name)}`
				: cur.mode === "slides" && m.kind === "note"
					? `${describeMidi(m)} on channel ${m.ch} → slide ${m.num - cur.firstNumber + 1}`
					: `${describeMidi(m)} on channel ${m.ch} → nothing (not in the list)`,
		);
	};
	const midiRef = useRef(onMidi);
	midiRef.current = onMidi;
	const tracks = useMidi((m) => midiRef.current(m));

	const save = () =>
		start(async () => {
			setError(null);
			const r = await saveMidiAction(s);
			if (r.ok) {
				setS(r.data);
				setSaved("Saved.");
			} else setError(r.error.message);
		});

	return (
		<div className="flex flex-col gap-6">
			<section className="flex flex-col gap-3 rounded-3xl border bg-card p-5">
				<h2 className="flex items-center gap-2 font-semibold text-lg">
					<Ear className="size-5 text-hc-accent" aria-hidden="true" />
					Test the connection
				</h2>
				<p className="text-muted-foreground text-sm">
					On the Sunday Mac in Chrome or Edge: tap Listen, then press play on
					the tracks computer. Each cue it sends shows here.
				</p>
				{tracks.state === "unsupported" ? (
					<p className="text-sm">
						This browser can't hear MIDI. Open this page in Chrome or Edge on a
						computer.
					</p>
				) : tracks.state === "on" ? (
					<div className="flex flex-wrap items-end gap-3">
						<label
							className="flex min-w-64 flex-col gap-1 text-sm"
							htmlFor="hc-tracks-input"
						>
							Listen to
							<select
								id="hc-tracks-input"
								className={select}
								value={tracks.inputId}
								onChange={(e) => tracks.setInputId(e.target.value)}
							>
								<option value="any">Every MIDI input</option>
								{tracks.inputs.map((i) => (
									<option key={i.id} value={i.id}>
										{i.name}
									</option>
								))}
							</select>
						</label>
						<Button type="button" variant="outline" onClick={tracks.disable}>
							Stop listening
						</Button>
					</div>
				) : (
					<div>
						<Button
							type="button"
							onClick={tracks.enable}
							disabled={tracks.state === "asking"}
						>
							<AudioLines className="size-4" aria-hidden="true" />
							Listen
						</Button>
						{tracks.state === "denied" ? (
							<p className="mt-2 text-hc-coral text-sm">
								MIDI was blocked. Click the icon at the left of the address bar,
								allow MIDI, then tap Listen again.
							</p>
						) : null}
					</div>
				)}
				<p
					role="status"
					className="min-h-11 rounded-2xl bg-muted px-4 py-3 text-sm"
				>
					{learning !== null
						? "Learning — send the cue from the tracks computer now…"
						: (heard ?? "Nothing heard yet.")}
				</p>
			</section>

			<section className="flex flex-col gap-4 rounded-3xl border bg-card p-5">
				<h2 className="font-semibold text-lg">How the cues work</h2>
				<fieldset className="flex flex-col gap-2" disabled={disabled}>
					<legend className="mb-2 font-medium text-sm">
						What each note does
					</legend>
					<label className="flex min-h-11 items-start gap-3 text-sm">
						<input
							type="radio"
							name="hc-midi-mode"
							className="mt-1 size-5"
							checked={s.mode === "map"}
							onChange={() => change((x) => ({ ...x, mode: "map" }))}
						/>
						<span>
							<b>Cue list</b> — each note means a part (Chorus, Bridge…) or
							Next. Works even when the words change.
						</span>
					</label>
					<label className="flex min-h-11 items-start gap-3 text-sm">
						<input
							type="radio"
							name="hc-midi-mode"
							className="mt-1 size-5"
							checked={s.mode === "slides"}
							onChange={() => change((x) => ({ ...x, mode: "slides" }))}
						/>
						<span>
							<b>Slide numbers</b> — the note number picks the slide in the song
							(the older ProPresenter way). Use this if your tracks already send
							slide numbers.
						</span>
					</label>
				</fieldset>
				<div className="grid gap-4 sm:grid-cols-2">
					<label className="flex flex-col gap-1 text-sm" htmlFor="hc-midi-ch">
						Listen on channel
						<select
							id="hc-midi-ch"
							className={select}
							disabled={disabled}
							value={s.channel ?? ""}
							onChange={(e) =>
								change((x) => ({
									...x,
									channel: e.target.value ? Number(e.target.value) : null,
								}))
							}
						>
							<option value="">Every channel</option>
							{Array.from({ length: 16 }, (_, i) => i + 1).map((c) => (
								<option key={c} value={c}>
									Channel {c}
								</option>
							))}
						</select>
					</label>
					<label
						className="flex flex-col gap-1 text-sm"
						htmlFor="hc-midi-first"
					>
						Numbers start at
						<select
							id="hc-midi-first"
							className={select}
							disabled={disabled}
							value={s.firstNumber}
							onChange={(e) =>
								change((x) => ({
									...x,
									firstNumber: e.target.value === "0" ? 0 : 1,
								}))
							}
						>
							<option value={1}>1 (program 1 = song 1)</option>
							<option value={0}>0 (program 0 = song 1)</option>
						</select>
					</label>
				</div>
				<label className="flex min-h-11 items-center gap-3 text-sm">
					<input
						type="checkbox"
						className="size-5"
						disabled={disabled}
						checked={s.songsByProgram}
						onChange={(e) =>
							change((x) => ({ ...x, songsByProgram: e.target.checked }))
						}
					/>
					A program change starts that song of the service (song 1, song 2…)
				</label>
			</section>

			<section className="flex flex-col gap-3 rounded-3xl border bg-card p-5">
				<h2 className="font-semibold text-lg">Cue list</h2>
				<p className="text-muted-foreground text-sm">
					{s.mode === "slides"
						? "With slide numbers, notes pick slides; controllers in this list still work."
						: "Tap Learn, then send the cue from the tracks computer — or keep the starter notes and set your tracks to send them."}
				</p>
				<ul className="flex flex-col gap-2">
					{s.rules.map((r, i) => (
						<li
							key={`${r.when.kind}-${r.when.num}`}
							className="grid items-center gap-2 rounded-2xl bg-muted/50 p-3 sm:grid-cols-[minmax(0,11rem)_minmax(0,12rem)_minmax(0,1fr)_auto]"
						>
							<span className="font-medium text-sm">
								{learning === i ? "Listening…" : describeMidi(r.when)}
							</span>
							<select
								className={select}
								disabled={disabled}
								value={r.action.do}
								aria-label="What it does"
								onChange={(e) =>
									setRule(i, (x) => ({
										...x,
										action: starter(e.target.value as MidiAction["do"], macros),
									}))
								}
							>
								{MIDI_ACTION_KINDS.filter(
									(k) => k.kind !== "macro" || macros.length > 0,
								).map((k) => (
									<option key={k.kind} value={k.kind}>
										{k.label}
									</option>
								))}
							</select>
							<div className="min-w-0">
								<ActionFields
									a={r.action}
									macros={macros}
									disabled={disabled}
									onChange={(action) => setRule(i, (x) => ({ ...x, action }))}
								/>
							</div>
							{canEdit ? (
								<div className="flex gap-1">
									<Button
										type="button"
										variant="outline"
										disabled={tracks.state !== "on"}
										onClick={() => setLearning(learning === i ? null : i)}
									>
										Learn
									</Button>
									<Button
										type="button"
										variant="ghost"
										aria-label={`Remove ${describeMidi(r.when)}`}
										onClick={() =>
											change((x) => ({
												...x,
												rules: x.rules.filter((_, j) => j !== i),
											}))
										}
									>
										<Trash2 className="size-4" aria-hidden="true" />
									</Button>
								</div>
							) : null}
						</li>
					))}
					{s.rules.length === 0 ? (
						<li className="text-muted-foreground text-sm">No cues yet.</li>
					) : null}
				</ul>
			</section>

			{canEdit ? (
				<div className="sticky bottom-4 flex flex-wrap items-center gap-3 rounded-3xl border bg-card p-3 shadow-lg">
					{s.rules.length < MAX_MIDI_RULES ? (
						<Button
							type="button"
							variant="outline"
							disabled={tracks.state !== "on"}
							onClick={() => setLearning("new")}
						>
							<Plus className="size-4" aria-hidden="true" />
							{learning === "new" ? "Send the cue now…" : "Learn a new cue"}
						</Button>
					) : null}
					<Button type="button" onClick={save} disabled={pending}>
						{pending ? "Saving…" : "Save cues"}
					</Button>
					<Button
						type="button"
						variant="ghost"
						onClick={() => change(() => DEFAULT_MIDI)}
					>
						Start again with the starter cues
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
