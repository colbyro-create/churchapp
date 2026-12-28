"use client";
// Heart City Present operator (docs/07 §§ 125–126). Pick a slide to put it on
// screen; Next / Back (arrow keys, space or a clicker) step through the
// whole service. Pictures, videos and the announcements loop get *ready*
// first (from the service or the Library tab) and only go up when you tap
// Show. Opens the projector, back-wall and lobby windows and keeps them in
// step — on this computer, so it keeps going if the internet drops.

import {
	ArrowLeft,
	ArrowRight,
	CircleOff,
	CloudDownload,
	Maximize2,
	Pause,
	Pencil,
	Play,
	RefreshCw,
	Tablet,
	Volume2,
	Wifi,
	WifiOff,
	X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HcMark } from "@/components/brand/hc-mark";
import { openChannel, type PresentMessage, type VideoStatus } from "../channel";
import type { Backdrop, Cue, MediaPlay } from "../deck";
import {
	frameFor,
	type Mode,
	type Position,
	positions,
	type Showing,
	step,
} from "../frame";
import {
	clockText,
	type FolderKind,
	VIDEO_END_LABEL,
	VIDEO_ENDS,
	type VideoEnd,
} from "../library-rules";
import { addMessageAction, setMessageStatusAction } from "../live-actions";
import type { RemoteCommand } from "../live-rules";
import {
	DEFAULT_MACROS,
	type Macro,
	macroCountdown,
	macroTarget,
} from "../macros";
import {
	DEFAULT_MIDI,
	describeMidi,
	describeMidiAction,
	type MidiMsg,
	type MidiSettings,
	midiAction,
	midiSlide,
	nthSong,
} from "../midi";
import {
	type Countdown,
	type MessageBar,
	pauseTimer,
	resumeTimer,
	type StageTimer,
	startTimer,
} from "../overlays";
import { isPartKey, partJump } from "../parts";
import {
	DEFAULT_SCREENS_DATA,
	frameForScreen,
	type ScreenConfig,
	type ScreensData,
	screenUrl,
} from "../screens";
import { bodySlides } from "../slides";
import type { Themes } from "../themes";
import {
	AddItem,
	BibleLookup,
	type EditorData,
	ItemEditor,
} from "./item-editor";
import { type LiveMessage, useLiveLink } from "./live-link";
import { useLocalFolder } from "./local-folder";
import { MediaStrip } from "./media-strip";
import { useMidi } from "./midi";
import { localize, useOfflineMedia } from "./offline";
import {
	OrderPanel,
	QuickWords,
	TAKE_DOWN_KEYS,
	TakeDown,
	type TakeDownKind,
	useDeviceSetting,
} from "./operator-panels";
import {
	MacroPad,
	ScreensMenu,
	SetupPicker,
	StageMessageBox,
	TracksMenu,
} from "./operator-show";
import { ToolsPanel } from "./operator-tools";
import { ProjectorScreen, StageScreen } from "./screens";
import {
	cueDomId,
	ServiceScroll,
	slideDomId,
	type ThumbSize,
} from "./service-scroll";

type Live = { cueId: string; slide: number } | null;

/** Loaded and waiting for Show. */
type Ready =
	| { kind: "media"; media: MediaPlay; end: VideoEnd; from: string }
	| { kind: "loop"; from: string };

export type LibraryFolder = {
	id: string;
	name: string;
	kind: FolderKind;
	items: Backdrop[];
};

function readyName(r: Ready): string {
	return r.kind === "loop" ? "Announcements loop" : r.media.name;
}

function toPos(cues: Cue[], live: Live): Position | null {
	if (!live) return null;
	const cue = cues.findIndex((c) => c.id === live.cueId);
	if (cue === -1) return null;
	const max = cues[cue].slides.length - 1;
	return { cue, slide: max < 0 ? -1 : Math.min(live.slide, max) };
}

function usePreload(backdrops: Backdrop[]) {
	const [ready, setReady] = useState(0);
	const key = backdrops.map((b) => b.id).join(",");
	// biome-ignore lint/correctness/useExhaustiveDependencies: keyed by ids
	useEffect(() => {
		setReady(0);
		const done = () => setReady((n) => n + 1);
		const els: (HTMLImageElement | HTMLVideoElement)[] = [];
		for (const b of backdrops) {
			if (!b.url) {
				done();
				continue;
			}
			if (b.kind === "image") {
				const img = new Image();
				img.onload = done;
				img.onerror = done;
				img.src = b.url;
				els.push(img);
			} else {
				const v = document.createElement("video");
				v.preload = "auto";
				v.muted = true;
				v.oncanplaythrough = done;
				v.onerror = done;
				v.src = b.url;
				v.load();
				els.push(v);
			}
		}
		return () => {
			for (const el of els) el.removeAttribute("src");
		};
	}, [key]);
	return Math.min(ready, backdrops.length);
}

const btn =
	"inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 font-semibold text-base transition-colors disabled:opacity-40";

export function Operator({
	planId,
	title,
	when,
	cues: rawCues,
	backdrops: rawBackdrops,
	library: rawLibrary,
	announcements: rawAnnouncements,
	loopSeconds,
	startsAt,
	themes,
	canEdit = false,
	editor,
	quickShow = false,
	bible = false,
	screens = DEFAULT_SCREENS_DATA,
	macros = DEFAULT_MACROS,
	midi = DEFAULT_MIDI,
}: {
	planId: string;
	title: string;
	when: string;
	cues: Cue[];
	backdrops: Backdrop[];
	library: LibraryFolder[];
	announcements: Backdrop[];
	loopSeconds: number;
	startsAt: string;
	themes: Themes;
	/** present.edit: Edit buttons on each item (docs/07 § 128). */
	canEdit?: boolean;
	/** Data the in-place editor needs (songs, translations, backdrops). */
	editor?: EditorData;
	/** The always-there quick show: no plan, so no iPad/phone link. */
	quickShow?: boolean;
	/** Quick show: Bible look-up allowed (Present editor + ESV key set). */
	bible?: boolean;
	/** Named screens + setups and Show buttons (docs/07 § 132). */
	screens?: ScreensData;
	macros?: Macro[];
	/** Tracks link cue map (docs/07 § 133). */
	midi?: MidiSettings;
}) {
	const router = useRouter();
	// "Get ready for Sunday": everything this service could show, saved here.
	const offlineList = useMemo(() => {
		const all = new Map<string, Backdrop>();
		for (const b of rawBackdrops) all.set(b.id, b);
		for (const c of rawCues) {
			if (c.media) all.set(c.media.id, c.media);
			if (c.backdrop) all.set(c.backdrop.id, c.backdrop);
		}
		for (const a of rawAnnouncements) all.set(a.id, a);
		for (const f of rawLibrary)
			if (f.kind === "props") for (const b of f.items) all.set(b.id, b);
		return [...all.values()];
	}, [rawBackdrops, rawCues, rawAnnouncements, rawLibrary]);
	const offline = useOfflineMedia(offlineList);
	const local = offline.local;
	// A passage from the quick Bible look-up, shown without saving it.
	const [quick, setQuick] = useState<Cue | null>(null);
	const cues = useMemo(() => {
		const all = rawCues.map((c) => ({
			...c,
			backdrop: localize(c.backdrop, local),
			media: localize(c.media, local),
		}));
		return quick ? [...all, quick] : all;
	}, [rawCues, local, quick]);
	const backdrops = useMemo(
		() => rawBackdrops.map((b) => localize(b, local)),
		[rawBackdrops, local],
	);
	const announcements = useMemo(
		() => rawAnnouncements.map((b) => localize(b, local)),
		[rawAnnouncements, local],
	);
	const library = useMemo(
		() =>
			rawLibrary.map((f) => ({
				...f,
				items: f.items.map((b) => localize(b, local)),
			})),
		[rawLibrary, local],
	);
	const propFiles = useMemo(
		() =>
			library
				.filter((f) => f.kind === "props")
				.flatMap((f) => f.items.filter((b) => b.kind === "image")),
		[library],
	);
	const [live, setLive] = useState<Live>(null);
	const [mode, setMode] = useState<Mode>("logo");
	const [viewing, setViewing] = useState<string | null>(
		cues.find((c) => c.kind !== "header")?.id ?? null,
	);
	const [seq, setSeq] = useState(1);
	const [online, setOnline] = useState(true);
	const [reloading, setReloading] = useState(false);
	const [ready, setReady] = useState<Ready | null>(null);
	const [showing, setShowing] = useState<Showing | null>(null);
	const [status, setStatus] = useState<VideoStatus | null>(null);
	const [countdown, setCountdownState] = useState<Countdown | null>(null);
	const [timer, setTimerState] = useState<StageTimer | null>(null);
	const [message, setMessageState] = useState<MessageBar | null>(null);
	const [shownLive, setShownLive] = useState<string | null>(null);
	const [activeProps, setActiveProps] = useState<string[]>([]);
	const [logoBug, setLogoBugState] = useState(false);
	const [lastRemote, setLastRemote] = useState<string | null>(null);
	// Show mode (docs/07 § 132): big buttons, slides, Back / Next — for
	// Sunday volunteers. Edit mode: everything, including editing.
	const [simple, setSimple] = useDeviceSetting("hc-present-show", true);
	const [setupId, setSetupId] = useState(screens.setups[0]?.id ?? "normal");
	const [stageMessage, setStageMessageState] = useState<{
		text: string;
		key: number;
	} | null>(null);
	const [lastMacro, setLastMacro] = useState<string | null>(null);
	const [size, setSize] = useDeviceSetting<ThumbSize>("hc-present-size", "m");
	const [editingId, setEditingId] = useState<string | null>(null);
	const [filter, setFilter] = useState("");
	const scroller = useRef<HTMLElement | null>(null);
	const channel = useRef<BroadcastChannel | null>(null);
	const list = useMemo(() => positions(cues), [cues]);
	const pos = toPos(cues, live);
	const props = useMemo(
		() => propFiles.filter((b) => activeProps.includes(b.id)),
		[propFiles, activeProps],
	);
	const screenOff = useMemo(
		() => screens.setups.find((x) => x.id === setupId)?.off ?? {},
		[screens.setups, setupId],
	);
	const extras = useMemo(
		() => ({
			screenOff,
			stageMessage,
			showing,
			announcements,
			loopSeconds,
			countdown,
			timer,
			message,
			props,
			logoBug,
			themes,
		}),
		[
			showing,
			announcements,
			loopSeconds,
			countdown,
			timer,
			message,
			props,
			logoBug,
			themes,
			screenOff,
			stageMessage,
		],
	);
	const frame = useMemo(
		() => frameFor(cues, pos, mode, seq, extras),
		[cues, pos, mode, seq, extras],
	);
	const frameRef = useRef(frame);
	frameRef.current = frame;
	// Everything this service might put up: backdrops, its videos, the loop.
	const preloadList = useMemo(() => {
		const all = new Map<string, Backdrop>();
		for (const b of backdrops) all.set(b.id, b);
		for (const c of cues) if (c.media) all.set(c.media.id, c.media);
		if (cues.some((c) => c.loop))
			for (const a of announcements) all.set(a.id, a);
		return [...all.values()];
	}, [backdrops, cues, announcements]);
	const loaded = usePreload(preloadList);

	useEffect(() => {
		const ch = openChannel(planId);
		channel.current = ch;
		if (!ch) return;
		ch.onmessage = (e: MessageEvent<PresentMessage>) => {
			if (e.data?.type === "hello") {
				ch.postMessage({ type: "frame", frame: frameRef.current });
			} else if (e.data?.type === "status") {
				setStatus(e.data.status);
			}
		};
		return () => ch.close();
	}, [planId]);

	useEffect(() => {
		channel.current?.postMessage({
			type: "frame",
			frame,
		} satisfies PresentMessage);
	}, [frame]);

	useEffect(() => {
		setOnline(navigator.onLine);
		const on = () => setOnline(true);
		const off = () => setOnline(false);
		window.addEventListener("online", on);
		window.addEventListener("offline", off);
		return () => {
			window.removeEventListener("online", on);
			window.removeEventListener("offline", off);
		};
	}, []);

	const goTo = useCallback(
		(p: Position | null) => {
			if (!p) return;
			const cue = cues[p.cue];
			setLive({ cueId: cue.id, slide: p.slide });
			setViewing(cue.id);
			setMode("live");
			setSeq((n) => n + 1);
		},
		[cues],
	);
	const clearShowing = useCallback(() => {
		setShowing(null);
		setStatus(null);
		setSeq((n) => n + 1);
	}, []);
	const show = useCallback(() => {
		if (!ready) return;
		const key = Date.now();
		setShowing(
			ready.kind === "loop"
				? { kind: "loop", key }
				: {
						kind: "media",
						media: ready.media,
						end: ready.end,
						key,
						paused: false,
						volume: 1,
					},
		);
		setStatus(null);
		setReady(null);
		setMode("live");
		setSeq((n) => n + 1);
	}, [ready]);
	const getReady = useCallback((r: Ready) => setReady(r), []);
	const setVideo = useCallback(
		(over: Partial<{ paused: boolean; volume: number; end: VideoEnd }>) => {
			setShowing((s) => (s?.kind === "media" ? { ...s, ...over } : s));
			setSeq((n) => n + 1);
		},
		[],
	);
	const seekTo = useCallback(
		(t: number) => {
			if (showing?.kind !== "media") return;
			channel.current?.postMessage({
				type: "seek",
				key: showing.key,
				t,
			} satisfies PresentMessage);
		},
		[showing],
	);
	// When a video ends: logo / black as chosen; "stay" keeps the last frame.
	useEffect(() => {
		if (
			!status?.ended ||
			showing?.kind !== "media" ||
			status.key !== showing.key
		)
			return;
		if (showing.end === "logo" || showing.end === "black") {
			setShowing(null);
			setMode(showing.end);
			setSeq((n) => n + 1);
		}
	}, [status, showing]);

	const move = useCallback(
		(by: 1 | -1) => {
			// A picture/video/loop is up: Next/Back takes it down and moves on.
			if (showing) {
				setShowing(null);
				setStatus(null);
				goTo(step(list, pos, by));
				return;
			}
			// From the logo/black screen, Next shows the current slide again.
			if (mode !== "live" && mode !== "clear" && pos) {
				setMode("live");
				setSeq((n) => n + 1);
				return;
			}
			goTo(step(list, pos, by));
		},
		[goTo, list, pos, mode, showing],
	);
	const toggle = useCallback((m: Mode) => {
		setMode((cur) => (cur === m ? "live" : m));
		setSeq((n) => n + 1);
	}, []);
	const bump = useCallback(() => setSeq((n) => n + 1), []);
	const setCountdown = useCallback(
		(c: Countdown | null) => {
			setCountdownState(c);
			bump();
		},
		[bump],
	);
	const setTimer = useCallback(
		(t: StageTimer | null) => {
			setTimerState(t);
			bump();
		},
		[bump],
	);
	const setMessage = useCallback(
		(m: MessageBar | null) => {
			setMessageState(m);
			if (!m) {
				setShownLive((id) => {
					if (id)
						setMessageStatusAction({ id, status: "done" }).catch(() => {});
					return null;
				});
			}
			bump();
		},
		[bump],
	);
	const toggleProp = useCallback(
		(id: string) => {
			setActiveProps((a) =>
				a.includes(id) ? a.filter((x) => x !== id) : [...a, id],
			);
			bump();
		},
		[bump],
	);
	const setLogoBug = useCallback(
		(on: boolean) => {
			setLogoBugState(on);
			bump();
		},
		[bump],
	);
	/** Clear all: words, pictures/videos, countdown, message and props. */
	const clearAll = useCallback(() => {
		setShowing(null);
		setStatus(null);
		setCountdownState(null);
		setMessage(null);
		setActiveProps([]);
		setMode("logo");
		bump();
	}, [bump, setMessage]);
	const showLive = useCallback(
		(m: LiveMessage) => {
			setShownLive((old) => {
				if (old && old !== m.id)
					setMessageStatusAction({ id: old, status: "done" }).catch(() => {});
				return m.id;
			});
			setMessageState({ text: m.text, key: Date.now() });
			setMessageStatusAction({ id: m.id, status: "shown" }).catch(() => {});
			bump();
		},
		[bump],
	);
	const doneLive = useCallback(
		(m: LiveMessage) => {
			setMessageStatusAction({ id: m.id, status: "done" }).catch(() => {});
			if (shownLive === m.id) {
				setShownLive(null);
				setMessageState(null);
				bump();
			}
		},
		[bump, shownLive],
	);
	const typedMessage = useCallback(
		(text: string) => {
			setMessage({ text, key: Date.now() });
			addMessageAction(text).catch(() => {});
		},
		[setMessage],
	);
	// iPad / phone remote → this computer.
	const onCommand = useCallback(
		(c: RemoteCommand) => {
			if (c.kind === "next") move(1);
			else if (c.kind === "back") move(-1);
			else if (c.kind === "goto") {
				const cue = cues.findIndex((x) => x.id === c.cueId);
				if (cue !== -1) {
					setShowing(null);
					goTo({
						cue,
						slide: cues[cue].slides.length
							? Math.min(c.slide, cues[cue].slides.length - 1)
							: -1,
					});
				}
			} else if (c.kind === "mode") {
				setMode(c.mode);
				bump();
			} else if (c.kind === "timer") {
				const now = Date.now();
				setTimerState((t) =>
					c.action === "start"
						? startTimer(c.minutes ?? 35, now)
						: c.action === "reset"
							? null
							: t
								? c.action === "pause"
									? pauseTimer(t, now)
									: resumeTimer(t, now)
								: t,
				);
				bump();
			}
			setLastRemote(
				new Date().toLocaleTimeString([], {
					hour: "numeric",
					minute: "2-digit",
					second: "2-digit",
				}),
			);
		},
		[move, cues, goTo, bump],
	);
	const liveState = useMemo(
		() => ({ frame, live, title }),
		[frame, live, title],
	);
	// Big videos straight from a folder on this computer (docs/07 § 130).
	const computer = useLocalFolder();
	const link = useLiveLink({
		planId,
		state: liveState,
		online: online && !quickShow,
		onCommand,
	});
	// Countdown reaches zero → logo, first item, or just come down.
	useEffect(() => {
		if (!countdown) return;
		const ms = countdown.endsAt - Date.now();
		const t = setTimeout(
			() => {
				const at = countdown.atZero;
				setCountdownState(null);
				if (at === "logo") setMode("logo");
				else if (at === "start") {
					setShowing(null);
					goTo(list[0] ?? null);
				}
				bump();
			},
			Math.max(0, ms + 900),
		);
		return () => clearTimeout(t);
	}, [countdown, goTo, list, bump]);

	const clearProps = useCallback(() => {
		setActiveProps([]);
		setLogoBugState(false);
		bump();
	}, [bump]);
	const takeDown = useCallback(
		(what: TakeDownKind) => {
			if (what === "all") clearAll();
			else if (what === "words") toggle("clear");
			else if (what === "media") clearShowing();
			else if (what === "props") clearProps();
			else if (what === "message") setMessage(null);
			else if (what === "countdown") setCountdown(null);
		},
		[clearAll, toggle, clearShowing, clearProps, setMessage, setCountdown],
	);
	const setStageMessage = useCallback(
		(text: string | null) => {
			setStageMessageState(text ? { text, key: Date.now() } : null);
			bump();
		},
		[bump],
	);
	/** One Show button: each of its steps, in order (docs/07 § 132). */
	const runMacro = useCallback(
		(m: Macro) => {
			const now = Date.now();
			let at = pos;
			for (const a of m.actions) {
				if (a.do === "screen") setMode(a.mode);
				else if (a.do === "clearAll") clearAll();
				else if (a.do === "loop") {
					setShowing({ kind: "loop", key: now });
					setStatus(null);
					setReady(null);
					setMode("live");
				} else if (a.do === "countdown")
					setCountdownState(macroCountdown(a.minutes, startsAt, now));
				else if (a.do === "goto") {
					const hit = macroTarget(cues, a.target, at);
					if (hit) {
						setShowing(null);
						goTo(hit);
						at = hit;
					}
				} else if (a.do === "setup") {
					if (screens.setups.some((x) => x.id === a.setupId))
						setSetupId(a.setupId);
				} else if (a.do === "message")
					setMessageState({ text: a.text, key: now });
				else if (a.do === "stage")
					setStageMessageState({ text: a.text, key: now });
				else if (a.do === "timer") setTimerState(startTimer(a.minutes, now));
			}
			setLastMacro(m.id);
			bump();
		},
		[pos, clearAll, startsAt, cues, goTo, screens.setups, bump],
	);
	// Tracks link (docs/07 § 133): MIDI cues from the multitracks computer.
	const [lastCue, setLastCue] = useState<string | null>(null);
	const onMidi = (m: MidiMsg) => {
		// Where part cues count from: the live song, else the one on screen
		// in the operator (so a cue before the first slide still works).
		const viewIdx = cues.findIndex((c) => c.id === viewing);
		const at = pos ?? (viewIdx >= 0 ? { cue: viewIdx, slide: -1 } : null);
		const slide = midiSlide(midi, m);
		if (slide !== null) {
			if (at && slide < (cues[at.cue]?.slides.length ?? 0)) {
				setShowing(null);
				goTo({ cue: at.cue, slide });
				setLastCue(`${describeMidi(m)} → slide ${slide + 1}`);
			}
			return;
		}
		const a = midiAction(midi, m);
		if (!a) return;
		const label = describeMidiAction(
			a,
			(id) => macros.find((x) => x.id === id)?.name,
		);
		setLastCue(`${describeMidi(m)} → ${label}`);
		if (a.do === "next") move(1);
		else if (a.do === "prev") move(-1);
		else if (a.do === "part" || a.do === "verse") {
			const hit = partJump(cues, at, a.do === "part" ? a.key : String(a.n));
			if (hit) {
				setShowing(null);
				goTo(hit);
			}
		} else if (a.do === "song") {
			const idx = nthSong(cues, a.n);
			if (idx !== null) {
				setShowing(null);
				goTo({ cue: idx, slide: 0 });
			}
		} else if (a.do === "screen") {
			setMode(a.mode);
			bump();
		} else if (a.do === "clearAll") clearAll();
		else if (a.do === "macro") {
			const mac = macros.find((x) => x.id === a.id);
			if (mac) runMacro(mac);
		}
	};
	const midiRef = useRef(onMidi);
	midiRef.current = onMidi;
	const tracks = useMidi((m) => midiRef.current(m));

	// Keep the live slide in view as the service moves along.
	useEffect(() => {
		if (!live) return;
		document
			.getElementById(slideDomId(live.cueId, live.slide))
			?.scrollIntoView({ block: "nearest", behavior: "smooth" });
	}, [live]);

	// Auto-advance (docs/07 § 128): the live item moves on by itself,
	// looping inside the item, until someone moves somewhere else.
	const liveCue = live ? cues.find((c) => c.id === live.cueId) : undefined;
	const advance = liveCue?.advanceSeconds ?? null;
	useEffect(() => {
		if (!live || !advance || mode !== "live" || showing || !liveCue) return;
		const count = liveCue.slides.length;
		if (count < 2) return;
		const t = setTimeout(() => {
			setLive({ cueId: live.cueId, slide: (live.slide + 1) % count });
			setSeq((n) => n + 1);
		}, advance * 1000);
		return () => clearTimeout(t);
	}, [live, advance, mode, showing, liveCue]);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (
				e.target instanceof HTMLElement &&
				e.target.closest("input,textarea,select")
			)
				return;
			const k = e.key;
			if (e.metaKey || e.ctrlKey || e.altKey) return;
			if (
				k === "ArrowRight" ||
				k === "ArrowDown" ||
				k === "PageDown" ||
				k === " "
			) {
				e.preventDefault();
				move(1);
			} else if (k === "ArrowLeft" || k === "ArrowUp" || k === "PageUp") {
				e.preventDefault();
				move(-1);
			} else if (k in TAKE_DOWN_KEYS) {
				e.preventDefault();
				takeDown(TAKE_DOWN_KEYS[k]);
			} else if (k === ".") toggle("black");
			else if (k === "l" || k === "L") toggle("logo");
			else if (k === "x" || k === "X") clearAll();
			else if (k === "Enter" && ready) {
				e.preventDefault();
				show();
			} else if (k === "Escape" && showing) clearShowing();
			else if (isPartKey(k)) {
				const hit = partJump(cues, pos, k);
				if (hit) {
					e.preventDefault();
					setShowing(null);
					goTo(hit);
				}
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [
		move,
		toggle,
		ready,
		show,
		showing,
		clearShowing,
		clearAll,
		takeDown,
		cues,
		pos,
		goTo,
	]);

	const openScreen = (sc: ScreenConfig) => {
		window.open(
			screenUrl(planId, sc),
			`hc-${sc.id}-${planId}`,
			"popup,width=960,height=540",
		);
	};
	const stagePreview = screens.screens.find((x) => x.role === "stage");

	const reload = () => {
		setReloading(true);
		router.refresh();
		setTimeout(() => setReloading(false), 1200);
	};

	const nextFrame = frameFor(cues, step(list, pos, 1), "live", 0, { themes });
	const readyFrame = ready
		? frameFor(cues, null, "live", 0, {
				themes,
				announcements,
				loopSeconds,
				showing:
					ready.kind === "loop"
						? { kind: "loop", key: 0 }
						: {
								kind: "media",
								media: ready.media,
								end: ready.end,
								key: 0,
								paused: true,
								volume: 0,
							},
			})
		: null;
	const cueReady = (c: Cue): Ready | null =>
		c.loop
			? { kind: "loop", from: c.id }
			: c.media
				? { kind: "media", media: c.media, end: c.media.end, from: c.id }
				: null;
	const showQuick = (ref: string, text: string) =>
		showLookUp(
			"scripture",
			`${ref} (look-up)`,
			bodySlides(text, { reference: ref, translation: "ESV" }),
		);
	const showWords = (text: string) =>
		showLookUp("words", "Typed words", bodySlides(text));
	const showLookUp = (
		kind: "scripture" | "words",
		title: string,
		slides: Cue["slides"],
	) => {
		if (!slides.length) return;
		const cue: Cue = {
			id: "quick-bible",
			kind,
			title,
			detail: quickShow ? "Not saved" : "Not saved in the service",
			slides,
			backdrop: cues.find((c) => c.backdrop)?.backdrop ?? null,
			stageNote: null,
			empty: null,
			credit: null,
			media: null,
			loop: false,
			missingParts: [],
		};
		setQuick(cue);
		setShowing(null);
		setLive({ cueId: cue.id, slide: 0 });
		setViewing(cue.id);
		setMode("live");
		setSeq((n) => n + 1);
	};
	const goToSlide = (p: Position) => {
		setShowing(null);
		goTo(p);
	};
	const readyCue = (c: Cue) => {
		setViewing(c.id);
		const r = cueReady(c);
		if (r) getReady(r);
	};
	const startEdit = (c: Cue) => setEditingId(c.id);
	const jumpTo = (id: string) =>
		document
			.getElementById(cueDomId(id))
			?.scrollIntoView({ block: "start", behavior: "smooth" });
	const editingCue = editingId
		? (cues.find((c) => c.id === editingId) ?? null)
		: null;
	const q = filter.trim().toLowerCase();
	const leftPanel = (
		<OrderPanel
			cues={cues}
			liveId={live?.cueId ?? null}
			viewing={viewing}
			filter={filter}
			onFilter={setFilter}
			matches={(c) =>
				!q ||
				c.title.toLowerCase().includes(q) ||
				c.slides.some((s) => s.text.toLowerCase().includes(q))
			}
			onPick={(c) => {
				setViewing(c.id);
				setEditingId(null);
				requestAnimationFrame(() => jumpTo(c.id));
			}}
			add={
				quickShow ? (
					<>
						<QuickWords onShow={showWords} />
						{bible ? (
							<BibleLookup planId={planId} canAdd={false} onShow={showQuick} />
						) : null}
					</>
				) : canEdit && editor ? (
					<>
						{editor.canOrder ? (
							<AddItem planId={planId} songs={editor.songs} />
						) : null}
						{editor.esv ? (
							<BibleLookup
								planId={planId}
								canAdd={editor.canOrder}
								onShow={showQuick}
							/>
						) : null}
					</>
				) : null
			}
		/>
	);
	const editorPanel =
		editingCue && editor ? (
			<ItemEditor
				key={editingCue.id}
				planId={planId}
				cue={editingCue}
				data={editor}
				themes={themes}
				onClose={() => {
					setEditingId(null);
					requestAnimationFrame(() => jumpTo(editingCue.id));
				}}
			/>
		) : null;
	const live2 =
		showing?.kind === "media" && status?.key === showing.key ? status : null;

	return (
		<div className="flex h-dvh flex-col bg-[#0b0f12] text-white">
			<header className="flex flex-wrap items-center gap-2 border-white/10 border-b bg-[#0B2E36] px-3 py-2">
				<Link
					href="/present"
					className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-white/80 hover:bg-white/10"
				>
					<ArrowLeft className="size-4" aria-hidden="true" />
					<span className="sr-only">All services</span>
					<HcMark className="h-5 w-auto text-[#0197B2]" title="" />
				</Link>
				<div className="min-w-0 flex-1">
					<p className="truncate font-semibold">{title}</p>
					<p className="truncate text-white/60 text-xs">{when}</p>
				</div>
				<span
					className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${online ? "bg-emerald-500/15 text-emerald-300" : "bg-[#F5B841]/20 text-[#F5B841]"}`}
					title={
						preloadList.length
							? `Loaded ${loaded} of ${preloadList.length} pictures and videos`
							: undefined
					}
				>
					{online ? (
						<Wifi className="size-3.5" aria-hidden="true" />
					) : (
						<WifiOff className="size-3.5" aria-hidden="true" />
					)}
					{online ? "Online" : "Offline — keeps going"}
				</span>
				{online && !quickShow ? (
					<span
						className={`hidden items-center gap-1.5 rounded-full px-3 py-1 text-xs lg:inline-flex ${link.remote ? "bg-[#0197B2]/25 text-[#5fd4e6]" : "bg-white/5 text-white/50"}`}
						title={
							lastRemote
								? `Last remote press ${lastRemote}`
								: "Open Preach on the iPad or Remote on a phone"
						}
					>
						<Tablet className="size-3.5" aria-hidden="true" />
						{link.remote ? "Remote connected" : "No remote"}
					</span>
				) : null}
				<button
					type="button"
					onClick={offline.download}
					disabled={offline.busy || !online}
					className={`${btn} min-h-11 px-4 text-sm ${offline.saved === offlineList.length && offlineList.length ? "bg-emerald-500/15 text-emerald-300" : "bg-white/10 hover:bg-white/15"}`}
					title="Save every picture and video for this service on this computer, so it keeps going with no internet"
				>
					<CloudDownload className="size-4" aria-hidden="true" />
					{offline.busy ? (
						`Saving ${offline.done}/${offline.total}…`
					) : offlineList.length && offline.saved === offlineList.length ? (
						"Ready offline"
					) : (
						<>
							<span className="hidden xl:inline">Get ready for Sunday</span>
							<span className="xl:hidden">Offline</span>
						</>
					)}
				</button>
				<button
					type="button"
					onClick={reload}
					className={`${btn} min-h-11 bg-white/10 px-3 text-sm hover:bg-white/15`}
					title="Get the latest changes made in the leader app"
					aria-label="Update slides"
				>
					<RefreshCw
						className={`size-4 ${reloading ? "animate-spin" : ""}`}
						aria-hidden="true"
					/>
				</button>
				<fieldset className="flex rounded-full bg-white/10 p-1">
					<legend className="sr-only">Mode</legend>
					{(
						[
							[true, "Show", "Big buttons and slides for Sunday"],
							[false, "Edit", "Everything, including editing"],
						] as const
					).map(([on, label, hint]) => (
						<button
							key={label}
							type="button"
							onClick={() => setSimple(on)}
							aria-pressed={simple === on}
							title={hint}
							className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 font-semibold text-sm ${simple === on ? "bg-[#F5B841] text-black" : "text-white/80 hover:bg-white/10"}`}
						>
							{on ? (
								<Maximize2 className="size-4" aria-hidden="true" />
							) : (
								<Pencil className="size-4" aria-hidden="true" />
							)}
							{label}
						</button>
					))}
				</fieldset>
				<SetupPicker
					setups={screens.setups}
					active={setupId}
					onPick={(id) => {
						setSetupId(id);
						bump();
					}}
				/>
				<TracksMenu
					state={tracks.state}
					inputs={tracks.inputs}
					inputId={tracks.inputId}
					onInput={tracks.setInputId}
					onEnable={tracks.enable}
					onDisable={tracks.disable}
					last={lastCue}
					canEdit={canEdit}
				/>
				<ScreensMenu
					screens={screens.screens}
					onOpen={openScreen}
					canEdit={canEdit}
				/>
			</header>

			<div
				className={`grid min-h-0 flex-1 grid-cols-1 ${simple ? "lg:grid-cols-[minmax(0,1fr)_24rem]" : "md:grid-cols-[13rem_minmax(0,1fr)] lg:grid-cols-[13rem_minmax(0,1fr)_18rem] xl:grid-cols-[15rem_minmax(0,1fr)_21rem]"}`}
			>
				{simple ? null : (
					<nav
						aria-label="Service order"
						className="hidden min-h-0 flex-col border-white/10 border-r bg-[#10171b] md:flex"
					>
						{leftPanel}
					</nav>
				)}

				<section
					aria-label="Slides"
					className="relative min-h-0 overflow-y-auto"
					ref={scroller}
				>
					{editorPanel ? (
						editorPanel
					) : (
						<>
							<div className="sticky top-0 z-20 flex items-center gap-2 border-white/10 border-b bg-[#0b0f12]/95 px-4 py-1.5 backdrop-blur">
								<span className="text-white/50 text-xs">
									Tap a slide to show it · keys V C B P E jump to song parts
								</span>
								<span className="flex-1" />
								<label className="flex items-center gap-2 text-white/60 text-xs">
									Size
									<input
										type="range"
										min={0}
										max={2}
										step={1}
										value={["s", "m", "l"].indexOf(size)}
										onChange={(e) =>
											setSize(
												(["s", "m", "l"] as const)[Number(e.target.value)] ??
													"m",
											)
										}
										className="w-24 accent-[#0197B2]"
									/>
								</label>
							</div>
							<ServiceScroll
								cues={cues}
								live={pos}
								themes={themes}
								size={simple ? "l" : size}
								announcements={announcements}
								readyFrom={ready?.from ?? null}
								showingId={
									showing
										? showing.kind === "loop"
											? "loop"
											: showing.media.id
										: null
								}
								canEdit={canEdit && !simple}
								quick={quickShow}
								onGo={goToSlide}
								onReady={readyCue}
								onEdit={startEdit}
							/>
						</>
					)}
				</section>

				<aside
					className={`hidden min-h-0 flex-col gap-3 overflow-y-auto border-white/10 border-l bg-[#10171b] p-3 lg:flex`}
				>
					{ready && readyFrame ? (
						<div className="flex flex-col gap-2 rounded-2xl bg-[#F5B841]/10 p-2 ring-1 ring-[#F5B841]/40">
							<Preview label={`Ready · ${readyName(ready)}`} ready>
								<ProjectorScreen preview frame={readyFrame} />
							</Preview>
							<button
								type="button"
								onClick={show}
								className={`${btn} bg-[#F26B4F] text-lg hover:bg-[#f47f66]`}
							>
								<Play className="size-5" aria-hidden="true" />
								Show
							</button>
						</div>
					) : null}
					<MacroPad
						macros={macros}
						setups={screens.setups}
						last={lastMacro}
						onRun={runMacro}
						big={simple}
						canEdit={canEdit && !quickShow}
					/>
					<Preview label="On screen now" live>
						<ProjectorScreen preview frame={frame} />
					</Preview>
					<Preview label="Up next">
						<ProjectorScreen preview frame={nextFrame} />
					</Preview>
					<TakeDown
						words={mode === "live" && !!frame.slide?.text && !showing}
						media={!!showing}
						props={activeProps.length > 0 || logoBug}
						message={!!message}
						countdown={!!countdown}
						onWords={() => toggle("clear")}
						onMedia={clearShowing}
						onProps={clearProps}
						onMessage={() => setMessage(null)}
						onCountdown={() => setCountdown(null)}
						onAll={clearAll}
					/>
					<StageMessageBox
						current={stageMessage?.text ?? null}
						onSend={setStageMessage}
					/>
					{simple ? null : (
						<>
							<ToolsPanel
								startsAt={startsAt}
								countdown={countdown}
								setCountdown={setCountdown}
								timer={timer}
								setTimer={setTimer}
								message={message}
								setMessage={setMessage}
								liveMessages={link.messages}
								onShowLive={showLive}
								onDoneLive={doneLive}
								onTyped={typedMessage}
								props={propFiles}
								activeProps={activeProps}
								toggleProp={toggleProp}
								logoBug={logoBug}
								setLogoBug={setLogoBug}
							/>
							<details className="rounded-2xl bg-white/5 p-2">
								<summary className="cursor-pointer px-1 font-semibold text-sm">
									{stagePreview?.name ?? "Stage"} preview
								</summary>
								<div className="mt-2 aspect-video overflow-hidden rounded-xl ring-1 ring-white/10">
									<StageScreen
										frame={frameForScreen(frame, stagePreview?.id ?? "stage")}
										layout={stagePreview?.layout}
									/>
								</div>
							</details>
						</>
					)}
				</aside>
			</div>

			{showing?.kind === "media" && showing.media.kind === "video" ? (
				<VideoBar
					showing={showing}
					status={live2}
					onPause={() => setVideo({ paused: !showing.paused })}
					onVolume={(v) => setVideo({ volume: v })}
					onEnd={(end) => setVideo({ end })}
					onSeek={seekTo}
				/>
			) : null}
			{simple ? null : (
				<div className="hidden h-28 md:block">
					<MediaStrip
						computer={computer}
						library={library}
						announcements={announcements}
						ready={ready}
						onReady={getReady}
					/>
				</div>
			)}
			<footer className="flex flex-wrap items-center justify-center gap-2 border-white/10 border-t bg-black/40 p-3">
				{ready ? (
					<div className="flex items-center gap-2 rounded-full bg-[#F5B841]/15 py-1 pr-1 pl-4 ring-1 ring-[#F5B841]/40">
						<span className="max-w-[12rem] truncate font-semibold text-[#F5B841] text-sm">
							Ready: {readyName(ready)}
						</span>
						{ready.kind === "media" && ready.media.kind === "video" ? (
							<label className="sr-only" htmlFor="ready-end">
								When it ends
							</label>
						) : null}
						{ready.kind === "media" && ready.media.kind === "video" ? (
							<select
								id="ready-end"
								value={ready.end}
								onChange={(e) =>
									setReady({ ...ready, end: e.target.value as VideoEnd })
								}
								className="h-10 rounded-full bg-white/10 px-3 text-sm"
								title="When it ends"
							>
								{VIDEO_ENDS.map((v) => (
									<option key={v} value={v}>
										At the end: {VIDEO_END_LABEL[v].toLowerCase()}
									</option>
								))}
							</select>
						) : null}
						<button
							type="button"
							onClick={() => setReady(null)}
							className="inline-flex size-10 items-center justify-center rounded-full hover:bg-white/10"
							aria-label="Not now"
						>
							<X className="size-4" aria-hidden="true" />
						</button>
						<button
							type="button"
							onClick={show}
							className={`${btn} bg-[#F26B4F] hover:bg-[#f47f66]`}
						>
							<Play className="size-5" aria-hidden="true" />
							Show
						</button>
					</div>
				) : null}
				{link.messages.some((m) => m.status === "waiting") ? (
					<span className="inline-flex min-h-12 items-center rounded-full bg-[#F26B4F] px-4 font-semibold">
						Nursery call waiting →
					</span>
				) : null}
				<button
					type="button"
					onClick={() => move(-1)}
					className={`${btn} ${simple ? "min-h-16 px-8 text-xl" : ""} bg-white/10 hover:bg-white/15`}
				>
					<ArrowLeft className="size-5" aria-hidden="true" />
					Back
				</button>
				<button
					type="button"
					onClick={() => move(1)}
					className={`${btn} ${simple ? "min-h-16 min-w-64 text-2xl" : "min-w-40 text-lg"} bg-[#016E82] hover:bg-[#0197B2]`}
				>
					Next
					<ArrowRight className="size-5" aria-hidden="true" />
				</button>
				<span className="mx-1 hidden h-8 w-px bg-white/15 sm:block" />
				<button
					type="button"
					onClick={() => toggle("logo")}
					aria-pressed={mode === "logo"}
					className={`${btn} ${mode === "logo" ? "bg-[#F5B841] text-black" : "bg-white/10 hover:bg-white/15"}`}
				>
					<HcMark className="h-3.5 w-auto" title="" />
					Logo <kbd className="text-xs opacity-60">L</kbd>
				</button>
				<button
					type="button"
					onClick={() => toggle("black")}
					aria-pressed={mode === "black"}
					className={`${btn} ${mode === "black" ? "bg-[#F5B841] text-black" : "bg-white/10 hover:bg-white/15"}`}
				>
					<CircleOff className="size-4" aria-hidden="true" />
					Black <kbd className="text-xs opacity-60">.</kbd>
				</button>
				<span className="hidden text-white/40 text-xs 2xl:inline">
					→ Next · ← Back · Enter show · Esc stop video · F1 clear all
				</span>
			</footer>
		</div>
	);
}

function Preview({
	label,
	live,
	ready,
	children,
}: {
	label: string;
	live?: boolean;
	ready?: boolean;
	children: React.ReactNode;
}) {
	return (
		<div className="flex flex-col gap-1.5">
			<span
				className={`truncate font-semibold text-xs uppercase tracking-wide ${live ? "text-[#F26B4F]" : ready ? "text-[#F5B841]" : "text-white/50"}`}
			>
				{label}
			</span>
			<div className="aspect-video overflow-hidden rounded-xl ring-1 ring-white/10">
				{children}
			</div>
		</div>
	);
}

/** Video controls while a video is up. */
function VideoBar({
	showing,
	status,
	onPause,
	onVolume,
	onEnd,
	onSeek,
}: {
	showing: Extract<Showing, { kind: "media" }>;
	status: VideoStatus | null;
	onPause: () => void;
	onVolume: (v: number) => void;
	onEnd: (e: VideoEnd) => void;
	onSeek: (t: number) => void;
}) {
	const duration = status?.duration ?? 0;
	const t = status?.t ?? 0;
	return (
		<div className="flex flex-wrap items-center gap-3 border-white/10 border-t bg-[#0B2E36] px-4 py-2">
			<button
				type="button"
				onClick={onPause}
				className={`${btn} min-h-11 bg-white/10 px-4 hover:bg-white/15`}
			>
				{showing.paused ? (
					<Play className="size-5" aria-hidden="true" />
				) : (
					<Pause className="size-5" aria-hidden="true" />
				)}
				{showing.paused ? "Play" : "Pause"}
			</button>
			<label className="flex min-w-[12rem] flex-1 items-center gap-2 text-sm">
				<span className="w-12 text-right text-white/60 tabular-nums">
					{clockText(t)}
				</span>
				<span className="sr-only">Jump to</span>
				<input
					type="range"
					min={0}
					max={Math.max(1, duration)}
					step={0.5}
					value={Math.min(t, duration)}
					onChange={(e) => onSeek(Number(e.target.value))}
					disabled={!duration}
					className="min-w-0 flex-1 accent-[#0197B2]"
				/>
			</label>
			<span className="font-bold text-2xl tabular-nums" aria-live="off">
				{duration ? `${clockText(duration - t)} left` : "—"}
			</span>
			<label className="flex items-center gap-2 text-sm">
				<Volume2 className="size-4" aria-hidden="true" />
				<span className="sr-only">Volume</span>
				<input
					type="range"
					min={0}
					max={1}
					step={0.05}
					value={showing.volume}
					onChange={(e) => onVolume(Number(e.target.value))}
					className="w-24 accent-[#0197B2]"
				/>
			</label>
			<label className="flex items-center gap-2 text-sm">
				<span className="text-white/60">At the end</span>
				<select
					value={showing.end}
					onChange={(e) => onEnd(e.target.value as VideoEnd)}
					className="h-11 rounded-full bg-white/10 px-3"
				>
					{VIDEO_ENDS.map((v) => (
						<option key={v} value={v}>
							{VIDEO_END_LABEL[v]}
						</option>
					))}
				</select>
			</label>
			{status?.blocked ? (
				<span className="rounded-full bg-[#F26B4F] px-3 py-1 font-semibold text-sm">
					No sound yet — click once on the projector window
				</span>
			) : !status ? (
				<span className="text-sm text-white/60">
					Waiting for the projector window…
				</span>
			) : null}
		</div>
	);
}
