"use client";
// Pieces of the one-window operator (docs/07 § 128): the service order on
// the left, the "Take down" grid on the right, and settings this computer
// remembers (Simple view, slide size).

import {
	BookOpen,
	CircleOff,
	Eraser,
	Film,
	Megaphone,
	MessageSquare,
	Music,
	Search,
	Sparkles,
	Timer,
	Type,
	X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Cue } from "../deck";

export type TakeDownKind =
	| "all"
	| "words"
	| "media"
	| "props"
	| "message"
	| "countdown";

/** F1–F6 take things off the screen (shown on each button). */
export const TAKE_DOWN_KEYS: Record<string, TakeDownKind> = {
	F1: "all",
	F2: "words",
	F3: "media",
	F4: "props",
	F5: "message",
	F6: "countdown",
};

/** A small setting this computer remembers (localStorage; never required). */
export function useDeviceSetting<T>(
	key: string,
	initial: T,
): [T, (v: T) => void] {
	const [value, setValue] = useState<T>(initial);
	useEffect(() => {
		try {
			const raw = localStorage.getItem(key);
			if (raw !== null) setValue(JSON.parse(raw) as T);
		} catch {
			// private mode / blocked storage: keep the default
		}
	}, [key]);
	const set = useCallback(
		(v: T) => {
			setValue(v);
			try {
				localStorage.setItem(key, JSON.stringify(v));
			} catch {
				// ignore
			}
		},
		[key],
	);
	return [value, set];
}

const ICON = {
	song: Music,
	scripture: BookOpen,
	words: Type,
	header: Type,
} as const;

export function OrderPanel({
	cues,
	liveId,
	viewing,
	filter,
	onFilter,
	matches,
	onPick,
	add,
}: {
	cues: Cue[];
	liveId: string | null;
	viewing: string | null;
	filter: string;
	onFilter: (v: string) => void;
	matches: (c: Cue) => boolean;
	onPick: (c: Cue) => void;
	add: React.ReactNode;
}) {
	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="flex flex-col gap-2 border-white/10 border-b p-2">
				<label className="relative block">
					<span className="sr-only">Find in this service</span>
					<Search
						className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-white/40"
						aria-hidden="true"
					/>
					<input
						type="search"
						value={filter}
						onChange={(e) => onFilter(e.target.value)}
						placeholder="Find a song or words"
						className="h-11 w-full rounded-xl bg-white/10 pr-3 pl-9 text-sm"
					/>
				</label>
				{add}
			</div>
			<p className="px-3 pt-2 font-semibold text-[11px] text-white/45 uppercase tracking-wide">
				Service order
			</p>
			<ol className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-2">
				{cues.filter(matches).map((c) => {
					const Icon = c.loop ? Megaphone : c.media ? Film : ICON[c.kind];
					return c.kind === "header" ? (
						<li key={c.id}>
							<button
								type="button"
								onClick={() => onPick(c)}
								className="w-full px-3 pt-3 pb-1 text-left font-bold text-[#5fd4e6] text-xs uppercase tracking-wide"
							>
								{c.title}
							</button>
						</li>
					) : (
						<li key={c.id}>
							<button
								type="button"
								onClick={() => onPick(c)}
								className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-1.5 text-left text-sm ${viewing === c.id ? "bg-white/10" : "hover:bg-white/5"}`}
							>
								<Icon
									className={`size-4 shrink-0 ${liveId === c.id ? "text-[#F26B4F]" : "text-white/40"}`}
									aria-hidden="true"
								/>
								<span className="min-w-0 flex-1">
									<span className="block truncate font-medium">{c.title}</span>
									<span className="block truncate text-white/45 text-xs">
										{c.media || c.loop
											? (c.detail ?? "Media")
											: c.slides.length
												? `${c.slides.length} ${c.slides.length === 1 ? "slide" : "slides"}`
												: (c.empty ?? "")}
									</span>
								</span>
								{liveId === c.id ? (
									<span className="rounded-full bg-[#F26B4F] px-2 py-0.5 font-bold text-[10px]">
										LIVE
									</span>
								) : null}
							</button>
						</li>
					);
				})}
			</ol>
		</div>
	);
}

export function TakeDown(p: {
	words: boolean;
	media: boolean;
	props: boolean;
	message: boolean;
	countdown: boolean;
	onWords: () => void;
	onMedia: () => void;
	onProps: () => void;
	onMessage: () => void;
	onCountdown: () => void;
	onAll: () => void;
}) {
	const items = [
		{ key: "F2", label: "Words", on: p.words, run: p.onWords, icon: Eraser },
		{
			key: "F3",
			label: "Video / picture",
			on: p.media,
			run: p.onMedia,
			icon: Film,
		},
		{ key: "F4", label: "Props", on: p.props, run: p.onProps, icon: Sparkles },
		{
			key: "F5",
			label: "Message",
			on: p.message,
			run: p.onMessage,
			icon: MessageSquare,
		},
		{
			key: "F6",
			label: "Countdown",
			on: p.countdown,
			run: p.onCountdown,
			icon: Timer,
		},
	];
	return (
		<section className="flex flex-col gap-2 rounded-2xl bg-white/5 p-2">
			<h3 className="px-1 font-semibold text-sm">Take down</h3>
			<div className="grid grid-cols-2 gap-1.5">
				<button
					type="button"
					onClick={p.onAll}
					className="col-span-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#F26B4F] font-semibold text-sm hover:bg-[#f47f66]"
					title="Take everything down and show the logo"
				>
					<X className="size-4" aria-hidden="true" />
					Clear all
					<kbd className="rounded bg-black/20 px-1.5 text-xs">F1</kbd>
				</button>
				{items.map((i) => (
					<button
						key={i.key}
						type="button"
						onClick={i.run}
						aria-pressed={i.on}
						disabled={!i.on && i.key !== "F2"}
						className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-left font-semibold text-xs disabled:opacity-35 ${i.on ? "bg-[#F5B841] text-black" : "bg-white/10 hover:bg-white/15"}`}
					>
						<i.icon className="size-3.5 shrink-0" aria-hidden="true" />
						<span className="min-w-0 flex-1 truncate">{i.label}</span>
						<kbd className="rounded bg-black/20 px-1 text-[10px]">{i.key}</kbd>
					</button>
				))}
				<span className="inline-flex min-h-11 items-center gap-1.5 px-2 text-[11px] text-white/45">
					<CircleOff className="size-3.5" aria-hidden="true" />
					Black = . · Logo = L
				</span>
			</div>
		</section>
	);
}

/**
 * Quick show (docs/07 § 129): type words and put them straight up — a
 * welcome line, a wedding couple's names, a verse read aloud. A blank line
 * starts a new slide. Nothing is saved.
 */
export function QuickWords({ onShow }: { onShow: (text: string) => void }) {
	const [text, setText] = useState("");
	return (
		<form
			className="flex flex-col gap-2"
			onSubmit={(e) => {
				e.preventDefault();
				if (text.trim()) onShow(text);
			}}
		>
			<label className="flex flex-col gap-1 text-white/70 text-xs">
				Type words to show
				<textarea
					value={text}
					onChange={(e) => setText(e.target.value)}
					rows={4}
					placeholder={"Welcome!\n\nA blank line starts a new slide."}
					className="rounded-xl bg-white/10 p-2 text-base text-white placeholder:text-white/40"
				/>
			</label>
			<button
				type="submit"
				disabled={!text.trim()}
				className="min-h-11 rounded-full bg-[#016E82] px-4 font-semibold text-sm hover:bg-[#0197B2] disabled:opacity-40"
			>
				Show words
			</button>
		</form>
	);
}
