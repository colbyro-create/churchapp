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
	Eraser,
	Folder,
	ListOrdered,
	Megaphone,
	MonitorUp,
	Pause,
	Play,
	Radio,
	RefreshCw,
	Store,
	Tablet,
	Users,
	Volume2,
	Wifi,
	WifiOff,
	Wrench,
	X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HcMark } from "@/components/brand/hc-mark";
import { openChannel, type PresentMessage, type VideoStatus } from "../channel";
import { asMediaPlay, type Backdrop, type Cue, type MediaPlay } from "../deck";
import {
	frameFor,
	isShowCue,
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
	type Countdown,
	type MessageBar,
	pauseTimer,
	resumeTimer,
	type StageTimer,
	startTimer,
} from "../overlays";
import type { Themes } from "../themes";
import { BackdropPreview } from "./backdrop-tile";
import { type LiveMessage, useLiveLink } from "./live-link";
import { localize, useOfflineMedia } from "./offline";
import { ToolsPanel } from "./operator-tools";
import { ProjectorScreen, StageScreen } from "./screens";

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
	const cues = useMemo(
		() =>
			rawCues.map((c) => ({
				...c,
				backdrop: localize(c.backdrop, local),
				media: localize(c.media, local),
			})),
		[rawCues, local],
	);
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
	const [left, setLeft] = useState<"service" | "library" | "tools">("service");
	const [countdown, setCountdownState] = useState<Countdown | null>(null);
	const [timer, setTimerState] = useState<StageTimer | null>(null);
	const [message, setMessageState] = useState<MessageBar | null>(null);
	const [shownLive, setShownLive] = useState<string | null>(null);
	const [activeProps, setActiveProps] = useState<string[]>([]);
	const [logoBug, setLogoBugState] = useState(false);
	const [lastRemote, setLastRemote] = useState<string | null>(null);
	const [folderId, setFolderId] = useState<string | null>(
		library[0]?.id ?? null,
	);
	const channel = useRef<BroadcastChannel | null>(null);
	const list = useMemo(() => positions(cues), [cues]);
	const pos = toPos(cues, live);
	const props = useMemo(
		() => propFiles.filter((b) => activeProps.includes(b.id)),
		[propFiles, activeProps],
	);
	const extras = useMemo(
		() => ({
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
	const link = useLiveLink({
		planId,
		state: liveState,
		online,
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

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (
				e.target instanceof HTMLElement &&
				e.target.closest("input,textarea,select")
			)
				return;
			const k = e.key;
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
			} else if (k === "b" || k === "B" || k === ".") toggle("black");
			else if (k === "c" || k === "C") toggle("clear");
			else if (k === "l" || k === "L") toggle("logo");
			else if (k === "x" || k === "X") clearAll();
			else if (k === "Enter" && ready) {
				e.preventDefault();
				show();
			} else if (k === "Escape" && showing) clearShowing();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [move, toggle, ready, show, showing, clearShowing, clearAll]);

	const openScreen = (kind: "projector" | "stage" | "lobby" | "stream") => {
		window.open(
			`/present/${planId}/screen/${kind}`,
			`hc-${kind}-${planId}`,
			"popup,width=960,height=540",
		);
	};

	const reload = () => {
		setReloading(true);
		router.refresh();
		setTimeout(() => setReloading(false), 1200);
	};

	const viewCue = cues.find((c) => c.id === viewing) ?? null;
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
	const folder = library.find((f) => f.id === folderId) ?? library[0];
	const live2 =
		showing?.kind === "media" && status?.key === showing.key ? status : null;

	return (
		<div className="flex h-dvh flex-col bg-[#0b0f12] text-white">
			<header className="flex flex-wrap items-center gap-3 border-white/10 border-b px-4 py-2">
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
				>
					{online ? (
						<Wifi className="size-3.5" aria-hidden="true" />
					) : (
						<WifiOff className="size-3.5" aria-hidden="true" />
					)}
					{online ? "Online" : "Offline — keeps going"}
					{preloadList.length
						? ` · loaded ${loaded}/${preloadList.length}`
						: ""}
				</span>
				{online ? (
					<span
						className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${link.remote ? "bg-[#0197B2]/25 text-[#5fd4e6]" : "bg-white/5 text-white/50"}`}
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
					{offline.busy
						? `Saving ${offline.done}/${offline.total}…`
						: offlineList.length && offline.saved === offlineList.length
							? "Ready offline"
							: `Get ready for Sunday${offlineList.length ? ` (${offline.saved}/${offlineList.length})` : ""}`}
				</button>
				<button
					type="button"
					onClick={reload}
					className={`${btn} min-h-11 bg-white/10 px-4 text-sm hover:bg-white/15`}
					title="Get the latest changes from the leader app"
				>
					<RefreshCw
						className={`size-4 ${reloading ? "animate-spin" : ""}`}
						aria-hidden="true"
					/>
					Update slides
				</button>
				<button
					type="button"
					onClick={() => openScreen("projector")}
					className={`${btn} min-h-11 bg-[#016E82] px-4 text-sm hover:bg-[#0197B2]`}
				>
					<MonitorUp className="size-4" aria-hidden="true" />
					Projector
				</button>
				<button
					type="button"
					onClick={() => openScreen("stage")}
					className={`${btn} min-h-11 bg-[#016E82] px-4 text-sm hover:bg-[#0197B2]`}
				>
					<Users className="size-4" aria-hidden="true" />
					Back wall
				</button>
				<button
					type="button"
					onClick={() => openScreen("lobby")}
					className={`${btn} min-h-11 bg-white/10 px-4 text-sm hover:bg-white/15`}
					title="A third screen that plays the announcements loop"
				>
					<Store className="size-4" aria-hidden="true" />
					Lobby
				</button>
				<button
					type="button"
					onClick={() => openScreen("stream")}
					className={`${btn} min-h-11 bg-white/10 px-4 text-sm hover:bg-white/15`}
					title="Words in a lower third over green, for the livestream switcher"
				>
					<Radio className="size-4" aria-hidden="true" />
					Livestream
				</button>
			</header>

			<div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[16rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)_22rem]">
				<nav
					aria-label="Service and library"
					className="hidden min-h-0 flex-col border-white/10 border-r md:flex"
				>
					<div className="grid grid-cols-3 gap-1 border-white/10 border-b p-2">
						{(
							[
								["service", "Service", ListOrdered],
								["library", "Library", Folder],
								["tools", "Tools", Wrench],
							] as const
						).map(([key, label, Icon]) => (
							<button
								key={key}
								type="button"
								onClick={() => setLeft(key)}
								aria-pressed={left === key}
								className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl font-semibold text-sm ${left === key ? "bg-[#016E82]" : "bg-white/5 hover:bg-white/10"}`}
							>
								<Icon className="size-4" aria-hidden="true" />
								{label}
								{key === "tools" &&
								link.messages.some((m) => m.status === "waiting") ? (
									<span className="size-2 rounded-full bg-[#F26B4F]" />
								) : null}
							</button>
						))}
					</div>
					{left === "tools" ? (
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
					) : left === "library" ? (
						<LibraryPanel
							library={library}
							folder={folder}
							onFolder={setFolderId}
							announcements={announcements}
							ready={ready}
							onReady={getReady}
						/>
					) : (
						<ol className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-2">
							{cues.map((c) =>
								c.kind === "header" ? (
									<li
										key={c.id}
										className="px-3 pt-3 pb-1 font-semibold text-[11px] text-white/45 uppercase tracking-wide"
									>
										{c.title}
									</li>
								) : (
									<li key={c.id}>
										<button
											type="button"
											onClick={() => {
												setViewing(c.id);
												const r = cueReady(c);
												if (r) getReady(r);
											}}
											className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm ${viewing === c.id ? "bg-white/12 bg-white/10" : "hover:bg-white/5"}`}
										>
											<span
												className={`size-2 shrink-0 rounded-full ${live?.cueId === c.id ? "bg-[#F26B4F]" : "bg-transparent"}`}
												aria-hidden="true"
											/>
											<span className="min-w-0 flex-1">
												<span className="block truncate font-medium">
													{c.title}
												</span>
												<span className="block truncate text-white/50 text-xs">
													{isShowCue(c)
														? `${c.detail} · tap to get ready`
														: c.slides.length
															? `${c.slides.length} ${c.slides.length === 1 ? "slide" : "slides"}`
															: c.empty}
													{!isShowCue(c) && c.detail ? ` · ${c.detail}` : ""}
												</span>
											</span>
										</button>
									</li>
								),
							)}
						</ol>
					)}
				</nav>

				<section aria-label="Slides" className="min-h-0 overflow-y-auto p-4">
					{/* Phones/narrow: pick an item here. */}
					<label className="mb-3 block md:hidden">
						<span className="sr-only">Item</span>
						<select
							value={viewing ?? ""}
							onChange={(e) => setViewing(e.target.value)}
							className="h-11 w-full rounded-xl bg-white/10 px-3"
						>
							{cues
								.filter((c) => c.kind !== "header")
								.map((c) => (
									<option key={c.id} value={c.id}>
										{c.title}
									</option>
								))}
						</select>
					</label>
					{viewCue ? (
						<>
							<div className="mb-3 flex flex-wrap items-baseline gap-x-3">
								<h2 className="font-semibold text-xl">{viewCue.title}</h2>
								{viewCue.detail ? (
									<span className="text-sm text-white/55">
										{viewCue.detail}
									</span>
								) : null}
								{viewCue.stageNote ? (
									<span className="text-[#F26B4F] text-sm">
										Band: {viewCue.stageNote}
									</span>
								) : null}
							</div>
							{isShowCue(viewCue) ? (
								<ShowCueCard
									cue={viewCue}
									announcements={announcements}
									isReady={ready?.from === viewCue.id}
									isShowing={
										!!showing &&
										(viewCue.loop
											? showing.kind === "loop"
											: showing.kind === "media" &&
												showing.media.id === viewCue.media?.id)
									}
									onReady={() => {
										const r = cueReady(viewCue);
										if (r) getReady(r);
									}}
								/>
							) : viewCue.slides.length === 0 ? (
								<button
									type="button"
									onClick={() =>
										goTo({
											cue: cues.indexOf(viewCue),
											slide: -1,
										})
									}
									className={`w-full max-w-md rounded-2xl border-2 p-1 text-left ${live?.cueId === viewCue.id ? "border-[#F26B4F]" : "border-transparent hover:border-white/30"}`}
								>
									<div className="aspect-video overflow-hidden rounded-xl">
										<ProjectorScreen
											preview
											frame={frameFor(
												cues,
												{ cue: cues.indexOf(viewCue), slide: -1 },
												"live",
												0,
												{ themes },
											)}
										/>
									</div>
									<p className="px-2 py-1 text-sm text-white/60">
										{viewCue.empty} Tap to show it.
									</p>
								</button>
							) : (
								<ol className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-4">
									{viewCue.slides.map((s, i) => {
										const isLive =
											live?.cueId === viewCue.id && pos?.slide === i;
										return (
											// biome-ignore lint/suspicious/noArrayIndexKey: fixed order
											<li key={i}>
												<button
													type="button"
													onClick={() =>
														goTo({ cue: cues.indexOf(viewCue), slide: i })
													}
													aria-current={isLive ? "true" : undefined}
													className={`w-full rounded-2xl border-2 p-1 text-left ${isLive ? "border-[#F26B4F]" : "border-transparent hover:border-white/30"}`}
												>
													<div className="aspect-video overflow-hidden rounded-xl">
														<ProjectorScreen
															preview
															frame={{
																...frameFor(
																	cues,
																	{ cue: cues.indexOf(viewCue), slide: i },
																	"live",
																	0,
																	{ themes },
																),
															}}
														/>
													</div>
													<p className="flex justify-between px-2 py-1 text-white/60 text-xs">
														<span>{s.label ?? `Slide ${i + 1}`}</span>
														<span>{i + 1}</span>
													</p>
												</button>
											</li>
										);
									})}
								</ol>
							)}
						</>
					) : (
						<p className="text-white/60">This service has no items yet.</p>
					)}
				</section>

				<aside className="hidden min-h-0 flex-col gap-3 overflow-y-auto border-white/10 border-l p-4 xl:flex">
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
					<Preview label="On screen now" live>
						<ProjectorScreen preview frame={frame} />
					</Preview>
					<Preview label="Up next">
						<ProjectorScreen preview frame={nextFrame} />
					</Preview>
					<Preview label="Back wall">
						<StageScreen frame={frame} />
					</Preview>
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
				{showing ? (
					<button
						type="button"
						onClick={clearShowing}
						className={`${btn} bg-[#F5B841] text-black`}
					>
						<X className="size-4" aria-hidden="true" />
						{showing.kind === "loop"
							? "Stop loop"
							: showing.media.kind === "video"
								? "Clear video"
								: "Clear picture"}
					</button>
				) : null}
				{link.messages.some((m) => m.status === "waiting") &&
				left !== "tools" ? (
					<button
						type="button"
						onClick={() => setLeft("tools")}
						className={`${btn} bg-[#F26B4F]`}
					>
						Nursery call waiting
					</button>
				) : null}
				<button
					type="button"
					onClick={() => move(-1)}
					className={`${btn} bg-white/10 hover:bg-white/15`}
				>
					<ArrowLeft className="size-5" aria-hidden="true" />
					Back
				</button>
				<button
					type="button"
					onClick={() => move(1)}
					className={`${btn} min-w-40 bg-[#016E82] text-lg hover:bg-[#0197B2]`}
				>
					Next
					<ArrowRight className="size-5" aria-hidden="true" />
				</button>
				<span className="mx-1 hidden h-8 w-px bg-white/15 sm:block" />
				<button
					type="button"
					onClick={() => toggle("clear")}
					aria-pressed={mode === "clear"}
					className={`${btn} ${mode === "clear" ? "bg-[#F5B841] text-black" : "bg-white/10 hover:bg-white/15"}`}
				>
					<Eraser className="size-4" aria-hidden="true" />
					Clear words
				</button>
				<button
					type="button"
					onClick={() => toggle("logo")}
					aria-pressed={mode === "logo"}
					className={`${btn} ${mode === "logo" ? "bg-[#F5B841] text-black" : "bg-white/10 hover:bg-white/15"}`}
				>
					<HcMark className="h-3.5 w-auto" title="" />
					Logo
				</button>
				<button
					type="button"
					onClick={() => toggle("black")}
					aria-pressed={mode === "black"}
					className={`${btn} ${mode === "black" ? "bg-[#F5B841] text-black" : "bg-white/10 hover:bg-white/15"}`}
				>
					<CircleOff className="size-4" aria-hidden="true" />
					Black
				</button>
				<button
					type="button"
					onClick={clearAll}
					className={`${btn} bg-white/10 hover:bg-white/15`}
					title="Take everything down (words, video, countdown, message, props) and show the logo"
				>
					<X className="size-4" aria-hidden="true" />
					Clear all
				</button>
				<span className="hidden text-white/40 text-xs lg:inline">
					Keys: → Next · ← Back · Enter show · Esc stop · C clear · L logo · B
					black · X clear all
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

/** The Library tab: folders of pictures/videos plus the announcements loop. */
function LibraryPanel({
	library,
	folder,
	onFolder,
	announcements,
	ready,
	onReady,
}: {
	library: LibraryFolder[];
	folder: LibraryFolder | undefined;
	onFolder: (id: string) => void;
	announcements: Backdrop[];
	ready: Ready | null;
	onReady: (r: Ready) => void;
}) {
	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="flex flex-col gap-1 border-white/10 border-b p-2">
				<button
					type="button"
					onClick={() => onReady({ kind: "loop", from: "library-loop" })}
					aria-pressed={ready?.kind === "loop"}
					className={`flex min-h-11 items-center gap-2 rounded-xl px-3 text-left font-semibold text-sm ${ready?.kind === "loop" ? "bg-[#F5B841]/20 text-[#F5B841]" : "bg-white/5 hover:bg-white/10"}`}
				>
					<Megaphone className="size-4 shrink-0" aria-hidden="true" />
					<span className="min-w-0 flex-1 truncate">Announcements loop</span>
					<span className="text-white/50 text-xs">{announcements.length}</span>
				</button>
				<label className="sr-only" htmlFor="lib-folder">
					Folder
				</label>
				<select
					id="lib-folder"
					value={folder?.id ?? ""}
					onChange={(e) => onFolder(e.target.value)}
					className="h-11 rounded-xl bg-white/10 px-3 text-sm"
				>
					{library.map((f) => (
						<option key={f.id} value={f.id}>
							{f.name} ({f.items.length})
						</option>
					))}
				</select>
			</div>
			<ul className="grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-2 overflow-y-auto p-2">
				{folder?.items.length ? (
					folder.items.map((m) => {
						const on = ready?.kind === "media" && ready.media.id === m.id;
						return (
							<li key={m.id}>
								<button
									type="button"
									onClick={() => {
										const media = asMediaPlay(m);
										onReady({
											kind: "media",
											media,
											end: media.end,
											from: `library-${m.id}`,
										});
									}}
									aria-pressed={on}
									className={`w-full rounded-xl border-2 p-0.5 text-left ${on ? "border-[#F5B841]" : "border-transparent hover:border-white/30"}`}
								>
									<BackdropPreview b={m} play={false} className="rounded-lg" />
									<span className="block truncate px-1 py-0.5 text-white/70 text-xs">
										{m.name}
									</span>
								</button>
							</li>
						);
					})
				) : (
					<li className="col-span-2 p-3 text-sm text-white/50">
						Nothing here yet. Add files in the leader app: Services → Media.
					</li>
				)}
			</ul>
		</div>
	);
}

/** A service item that shows a picture, video or the loop. */
function ShowCueCard({
	cue,
	announcements,
	isReady,
	isShowing,
	onReady,
}: {
	cue: Cue;
	announcements: Backdrop[];
	isReady: boolean;
	isShowing: boolean;
	onReady: () => void;
}) {
	const first = cue.loop ? announcements[0] : cue.media;
	return (
		<div className="flex max-w-xl flex-col gap-3">
			<div
				className={`rounded-2xl border-2 p-1 ${isShowing ? "border-[#F26B4F]" : isReady ? "border-[#F5B841]" : "border-transparent"}`}
			>
				{first ? (
					<BackdropPreview b={first} play={false} />
				) : (
					<div className="flex aspect-video items-center justify-center rounded-xl bg-white/5 text-sm text-white/50">
						The announcements loop is empty.
					</div>
				)}
			</div>
			<p className="text-sm text-white/60">
				{cue.loop
					? `Plays ${announcements.length} announcement ${announcements.length === 1 ? "slide" : "slides"} one after another.`
					: cue.media?.kind === "video"
						? "Plays with sound on the projector."
						: "Shows this picture full screen."}
			</p>
			{isShowing ? (
				<p className="font-semibold text-[#F26B4F]">On screen now</p>
			) : isReady ? (
				<p className="font-semibold text-[#F5B841]">
					Ready — tap Show when it's time.
				</p>
			) : (
				<button
					type="button"
					onClick={onReady}
					className={`${btn} self-start bg-white/10 hover:bg-white/15`}
				>
					Get it ready
				</button>
			)}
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
