"use client";
// Show-mode pieces of the operator (docs/07 § 132): the big buttons
// ("macros"), the screen setup picker, the screens menu and the
// message-to-the-stage box.
import { AudioLines, Megaphone, MonitorUp, Settings2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { describeAction, type Macro, type MacroColor } from "../macros";
import { cleanMessage } from "../overlays";
import type { ScreenConfig, ScreenSetup } from "../screens";
import type { MidiInputInfo, MidiState } from "./midi";

const btn =
	"inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 font-semibold transition-colors";

export const MACRO_BG: Record<MacroColor, string> = {
	teal: "bg-[#016E82] hover:bg-[#0197B2] text-white",
	coral: "bg-[#F26B4F] hover:bg-[#f47f66] text-white",
	sun: "bg-[#F5B841] hover:bg-[#f7c561] text-[#0B2E36]",
	deep: "bg-[#0B2E36] hover:bg-[#123f4a] text-white ring-1 ring-white/20",
};

/** The big Show buttons. */
export function MacroPad({
	macros,
	setups,
	last,
	onRun,
	big = false,
	canEdit = false,
}: {
	macros: Macro[];
	setups: ScreenSetup[];
	last: string | null;
	onRun: (m: Macro) => void;
	big?: boolean;
	canEdit?: boolean;
}) {
	const setupName = (id: string) =>
		setups.find((s) => s.id === id)?.name ?? null;
	if (!macros.length) {
		return canEdit ? (
			<Link
				href="/slides/buttons"
				className="rounded-2xl bg-white/5 p-3 text-sm text-white/70 hover:bg-white/10"
			>
				No Show buttons yet — set them up
			</Link>
		) : null;
	}
	return (
		<section aria-label="Show buttons" className="flex flex-col gap-2">
			<div className="flex items-center justify-between px-1">
				<h2 className="font-semibold text-sm text-white/80">Show buttons</h2>
				{canEdit ? (
					<Link
						href="/slides/buttons"
						className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-white/60 text-xs hover:bg-white/10"
					>
						<Settings2 className="size-3.5" aria-hidden="true" />
						Change
					</Link>
				) : null}
			</div>
			<div className="grid grid-cols-2 gap-2">
				{macros.map((m) => (
					<button
						key={m.id}
						type="button"
						onClick={() => onRun(m)}
						title={m.actions
							.map((a) => describeAction(a, setupName))
							.join(" · ")}
						className={`flex flex-col items-start justify-center rounded-2xl px-4 text-left font-bold transition-colors ${big ? "min-h-20 text-lg" : "min-h-14"} ${MACRO_BG[m.color]} ${last === m.id ? "ring-4 ring-white/70" : ""}`}
					>
						{m.name}
						<span className="line-clamp-1 font-normal text-xs opacity-80">
							{m.actions.map((a) => describeAction(a, setupName)).join(" · ") ||
								"Does nothing yet"}
						</span>
					</button>
				))}
			</div>
		</section>
	);
}

/** Which screen setup is on (Normal, Words off the livestream, …). */
export function SetupPicker({
	setups,
	active,
	onPick,
}: {
	setups: ScreenSetup[];
	active: string;
	onPick: (id: string) => void;
}) {
	if (setups.length < 2) return null;
	return (
		<label className="flex items-center gap-2 text-sm">
			<span className="hidden text-white/60 xl:inline">Screens:</span>
			<select
				value={active}
				onChange={(e) => onPick(e.target.value)}
				className="h-11 max-w-[14rem] rounded-full bg-white/10 px-3 text-sm"
				aria-label="Screen setup"
			>
				{setups.map((s) => (
					<option key={s.id} value={s.id} className="text-black">
						{s.name}
					</option>
				))}
			</select>
		</label>
	);
}

/** Open any named screen in its own window. */
export function ScreensMenu({
	screens,
	onOpen,
	canEdit,
}: {
	screens: ScreenConfig[];
	onOpen: (s: ScreenConfig) => void;
	canEdit: boolean;
}) {
	return (
		<details className="relative">
			<summary
				className={`${btn} min-h-11 cursor-pointer list-none bg-[#016E82] px-4 text-sm hover:bg-[#0197B2]`}
			>
				<MonitorUp className="size-4" aria-hidden="true" />
				Open screens
			</summary>
			<div className="absolute right-0 z-30 mt-2 flex w-64 flex-col gap-1 rounded-2xl bg-[#13202a] p-2 shadow-xl ring-1 ring-white/10">
				{screens.map((s) => (
					<button
						key={s.id}
						type="button"
						onClick={() => onOpen(s)}
						className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-left text-sm hover:bg-white/10"
					>
						<MonitorUp className="size-4 shrink-0" aria-hidden="true" />
						<span className="min-w-0 truncate">{s.name}</span>
					</button>
				))}
				{canEdit ? (
					<Link
						href="/slides/screens"
						className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm text-white/70 hover:bg-white/10"
					>
						<Settings2 className="size-4" aria-hidden="true" />
						Set up screens
					</Link>
				) : null}
			</div>
		</details>
	);
}

const STAGE_QUICK = [
	"Repeat the chorus",
	"One more time",
	"Wrap it up",
	"5 minutes left",
];

/** A note only the stage screens show. */
export function StageMessageBox({
	current,
	onSend,
}: {
	current: string | null;
	onSend: (text: string | null) => void;
}) {
	const [text, setText] = useState("");
	return (
		<section
			aria-label="Message to the stage"
			className="flex flex-col gap-2 rounded-2xl bg-white/5 p-3"
		>
			<h2 className="flex items-center gap-2 font-semibold text-sm">
				<Megaphone className="size-4 text-[#F5B841]" aria-hidden="true" />
				Message to the stage
			</h2>
			{current ? (
				<div className="flex items-center gap-2 rounded-xl bg-[#F5B841] py-1 pr-1 pl-3 font-semibold text-[#0B2E36] text-sm">
					<span className="min-w-0 flex-1 truncate">{current}</span>
					<button
						type="button"
						onClick={() => onSend(null)}
						className="inline-flex size-10 items-center justify-center rounded-full hover:bg-black/10"
						aria-label="Take the stage message down"
					>
						<X className="size-4" aria-hidden="true" />
					</button>
				</div>
			) : null}
			<div className="flex flex-wrap gap-1.5">
				{STAGE_QUICK.map((q) => (
					<button
						key={q}
						type="button"
						onClick={() => onSend(q)}
						className="min-h-11 rounded-full bg-white/10 px-3 text-xs hover:bg-white/15"
					>
						{q}
					</button>
				))}
			</div>
			<form
				className="flex gap-2"
				onSubmit={(e) => {
					e.preventDefault();
					const t = cleanMessage(text);
					if (!t) return;
					onSend(t);
					setText("");
				}}
			>
				<label htmlFor="stage-msg" className="sr-only">
					Type a message for the stage
				</label>
				<input
					id="stage-msg"
					value={text}
					onChange={(e) => setText(e.target.value)}
					placeholder="Type a note for the band…"
					className="h-11 min-w-0 flex-1 rounded-full bg-white/10 px-4 text-sm"
				/>
				<button
					type="submit"
					className={`${btn} min-h-11 bg-[#F5B841] px-4 text-[#0B2E36] text-sm`}
				>
					Send
				</button>
			</form>
		</section>
	);
}

/** Tracks link status + set-up, in the operator header (docs/07 § 133). */
export function TracksMenu({
	state,
	inputs,
	inputId,
	onInput,
	onEnable,
	onDisable,
	last,
	canEdit,
}: {
	state: MidiState;
	inputs: MidiInputInfo[];
	inputId: string;
	onInput: (id: string) => void;
	onEnable: () => void;
	onDisable: () => void;
	last: string | null;
	canEdit: boolean;
}) {
	const on = state === "on";
	return (
		<details className="relative">
			<summary
				className={`${btn} min-h-11 cursor-pointer list-none px-4 text-sm ring-1 ${on ? "bg-[#0B2E36] ring-[#0197B2]" : "bg-white/5 ring-white/15 hover:bg-white/10"}`}
			>
				<span
					className={`size-2.5 rounded-full ${on ? (last ? "bg-emerald-400" : "bg-[#F5B841]") : "bg-white/30"}`}
					aria-hidden="true"
				/>
				<AudioLines className="size-4" aria-hidden="true" />
				Tracks
			</summary>
			<div className="absolute right-0 z-30 mt-2 flex w-80 flex-col gap-3 rounded-2xl bg-[#13202a] p-4 text-sm shadow-xl ring-1 ring-white/10">
				<p className="text-white/80">
					The slides follow MIDI cues from your multitracks computer (e.g.
					Playback).
				</p>
				{state === "unsupported" ? (
					<p className="rounded-xl bg-[#F5B841]/15 p-3 text-[#F5B841]">
						This browser can't hear MIDI. Use Chrome or Edge on the Mac.
					</p>
				) : state === "denied" ? (
					<p className="rounded-xl bg-[#F26B4F]/15 p-3 text-[#ffb3a3]">
						MIDI was blocked. Click the icon at the left of the address bar,
						allow MIDI, then try again.
					</p>
				) : null}
				{on ? (
					<>
						<label className="flex flex-col gap-1" htmlFor="hc-midi-input">
							<span className="text-white/60">Listen to</span>
							<select
								id="hc-midi-input"
								value={inputId}
								onChange={(e) => onInput(e.target.value)}
								className="min-h-11 rounded-xl bg-white/10 px-3"
							>
								<option value="any">Every MIDI input</option>
								{inputs.map((i) => (
									<option key={i.id} value={i.id}>
										{i.name}
									</option>
								))}
							</select>
						</label>
						{inputs.length === 0 ? (
							<p className="text-[#F5B841]">
								No MIDI inputs found. Plug in the MIDI box, or turn on the IAC
								Driver in Audio MIDI Setup.
							</p>
						) : null}
						<p className="text-white/60">
							Last cue: <span className="text-white">{last ?? "none yet"}</span>
						</p>
						<button
							type="button"
							onClick={onDisable}
							className={`${btn} min-h-11 bg-white/10 text-sm hover:bg-white/15`}
						>
							Stop listening
						</button>
					</>
				) : state !== "unsupported" ? (
					<button
						type="button"
						onClick={onEnable}
						disabled={state === "asking"}
						className={`${btn} min-h-11 bg-[#016E82] text-sm hover:bg-[#0197B2]`}
					>
						Listen for tracks
					</button>
				) : null}
				{canEdit ? (
					<Link
						href="/slides/tracks"
						className="flex min-h-11 items-center gap-2 rounded-xl px-1 text-white/70 hover:text-white"
					>
						<Settings2 className="size-4" aria-hidden="true" />
						Set up cues
					</Link>
				) : null}
			</div>
		</details>
	);
}
