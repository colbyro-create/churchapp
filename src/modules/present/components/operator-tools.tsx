"use client";
// Operator "Tools" tab (docs/07 § 127): countdown, sermon timer, message
// bar (incl. nursery calls from the kids station), props and corner logo.

import {
	Baby,
	Check,
	Clock,
	MessageSquare,
	Pause,
	Play,
	RotateCcw,
	Sparkles,
	Timer,
	X,
} from "lucide-react";
import { useState } from "react";
import type { Backdrop } from "../deck";
import {
	type Countdown,
	cleanMessage,
	countdownEnd,
	MESSAGE_MAX,
	type MessageBar,
	pauseTimer,
	resumeTimer,
	type StageTimer,
	signedClock,
	startTimer,
	timerLeft,
} from "../overlays";
import type { LiveMessage } from "./live-link";
import { useNow } from "./overlays";

const chip =
	"inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 font-semibold text-sm transition-colors disabled:opacity-40";
const field = "h-11 rounded-xl bg-white/10 px-3 text-sm";

function Section({
	icon: Icon,
	title,
	children,
}: {
	icon: typeof Clock;
	title: string;
	children: React.ReactNode;
}) {
	return (
		<section className="flex flex-col gap-2 rounded-2xl bg-white/5 p-3">
			<h3 className="flex items-center gap-2 font-semibold text-sm">
				<Icon className="size-4 text-[#5fd4e6]" aria-hidden="true" />
				{title}
			</h3>
			{children}
		</section>
	);
}

export function ToolsPanel(p: {
	startsAt: string;
	countdown: Countdown | null;
	setCountdown: (c: Countdown | null) => void;
	timer: StageTimer | null;
	setTimer: (t: StageTimer | null) => void;
	message: MessageBar | null;
	setMessage: (m: MessageBar | null) => void;
	liveMessages: LiveMessage[];
	onShowLive: (m: LiveMessage) => void;
	onDoneLive: (m: LiveMessage) => void;
	onTyped: (text: string) => void;
	props: Backdrop[];
	activeProps: string[];
	toggleProp: (id: string) => void;
	logoBug: boolean;
	setLogoBug: (on: boolean) => void;
}) {
	const now = useNow(true, 500);
	const [cdMin, setCdMin] = useState("5");
	const [cdLabel, setCdLabel] = useState("Service starts in");
	const [cdStyle, setCdStyle] = useState<Countdown["style"]>("big");
	const [cdZero, setCdZero] = useState<Countdown["atZero"]>("logo");
	const [tMin, setTMin] = useState("35");
	const [typed, setTyped] = useState("");
	const start = Date.parse(p.startsAt);
	const startsSoon =
		now !== null && start > now && start - now < 3 * 60 * 60 * 1000;
	const startCd = (input: { minutes: number } | { at: Date }) =>
		p.setCountdown({
			endsAt: countdownEnd(input, Date.now()),
			style: cdStyle,
			label: cdLabel.trim().slice(0, 40),
			atZero: cdZero,
		});
	const t = p.timer;
	const tLeft = t && now !== null ? timerLeft(t, now) : null;
	const waiting = p.liveMessages.filter((m) => m.status === "waiting");

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-2">
			{waiting.length ? (
				<Section icon={Baby} title="Waiting for the screen">
					<ul className="flex flex-col gap-2">
						{waiting.map((m) => (
							<li
								key={m.id}
								className="rounded-xl bg-[#F26B4F]/15 p-2 ring-1 ring-[#F26B4F]/40"
							>
								<p className="text-sm">{m.text}</p>
								<div className="mt-2 flex gap-2">
									<button
										type="button"
										onClick={() => p.onShowLive(m)}
										className={`${chip} bg-[#F26B4F]`}
									>
										<Play className="size-4" aria-hidden="true" />
										Show
									</button>
									<button
										type="button"
										onClick={() => p.onDoneLive(m)}
										className={`${chip} bg-white/10`}
									>
										<Check className="size-4" aria-hidden="true" />
										Done
									</button>
								</div>
							</li>
						))}
					</ul>
				</Section>
			) : null}

			<Section icon={MessageSquare} title="Message bar">
				{p.message ? (
					<div className="flex flex-col items-start gap-2 rounded-xl bg-[#0197B2]/20 p-3">
						<p className="text-sm">{p.message.text}</p>
						<button
							type="button"
							onClick={() => p.setMessage(null)}
							className={`${chip} bg-[#F5B841] text-black`}
						>
							<X className="size-4" aria-hidden="true" />
							Take down
						</button>
					</div>
				) : null}
				<form
					className="flex gap-2"
					onSubmit={(e) => {
						e.preventDefault();
						const text = cleanMessage(typed);
						if (!text) return;
						p.onTyped(text);
						setTyped("");
					}}
				>
					<label htmlFor="msg-text" className="sr-only">
						Message
					</label>
					<input
						id="msg-text"
						value={typed}
						maxLength={MESSAGE_MAX}
						onChange={(e) => setTyped(e.target.value)}
						placeholder="e.g. The owner of a white Ford, lights on"
						className={`${field} min-w-0 flex-1`}
					/>
					<button type="submit" className={`${chip} bg-[#016E82]`}>
						Show
					</button>
				</form>
			</Section>

			<Section icon={Clock} title="Countdown">
				{p.countdown ? (
					<div className="flex items-center gap-2">
						<span className="font-bold text-2xl tabular-nums">
							{now !== null
								? signedClock(
										Math.max(0, Math.ceil((p.countdown.endsAt - now) / 1000)),
									)
								: ""}
						</span>
						<button
							type="button"
							onClick={() => p.setCountdown(null)}
							className={`${chip} ml-auto bg-[#F5B841] text-black`}
						>
							<X className="size-4" aria-hidden="true" />
							Stop
						</button>
					</div>
				) : (
					<>
						<div className="grid grid-cols-2 gap-2">
							<label className="flex flex-col gap-1 text-white/70 text-xs">
								Words above
								<input
									value={cdLabel}
									maxLength={40}
									onChange={(e) => setCdLabel(e.target.value)}
									className={field}
								/>
							</label>
							<label className="flex flex-col gap-1 text-white/70 text-xs">
								Minutes
								<input
									type="number"
									min={1}
									max={120}
									value={cdMin}
									onChange={(e) => setCdMin(e.target.value)}
									className={field}
								/>
							</label>
							<label className="flex flex-col gap-1 text-white/70 text-xs">
								Look
								<select
									value={cdStyle}
									onChange={(e) =>
										setCdStyle(e.target.value as Countdown["style"])
									}
									className={field}
								>
									<option value="big">Big in the middle</option>
									<option value="corner">Small in the corner</option>
								</select>
							</label>
							<label className="flex flex-col gap-1 text-white/70 text-xs">
								At zero
								<select
									value={cdZero}
									onChange={(e) =>
										setCdZero(e.target.value as Countdown["atZero"])
									}
									className={field}
								>
									<option value="logo">Show the logo</option>
									<option value="start">Start the first song</option>
									<option value="stay">Just take it down</option>
								</select>
							</label>
						</div>
						<div className="flex flex-wrap gap-2">
							<button
								type="button"
								onClick={() => startCd({ minutes: Number(cdMin) || 5 })}
								className={`${chip} bg-[#016E82]`}
							>
								<Play className="size-4" aria-hidden="true" />
								Start {Number(cdMin) || 5} min
							</button>
							{startsSoon ? (
								<button
									type="button"
									onClick={() => startCd({ at: new Date(start) })}
									className={`${chip} bg-white/10`}
								>
									Count down to service start
								</button>
							) : null}
						</div>
					</>
				)}
			</Section>

			<Section icon={Timer} title="Sermon timer (back wall + iPad)">
				{t && tLeft !== null ? (
					<div className="flex flex-wrap items-center gap-2">
						<span
							className={`font-bold text-2xl tabular-nums ${tLeft < 0 ? "text-[#F26B4F]" : tLeft <= 120 ? "text-[#F5B841]" : ""}`}
						>
							{signedClock(tLeft)}
						</span>
						{t.endsAt === null ? (
							<button
								type="button"
								onClick={() => p.setTimer(resumeTimer(t, Date.now()))}
								className={`${chip} bg-[#016E82]`}
							>
								<Play className="size-4" aria-hidden="true" />
								Go on
							</button>
						) : (
							<button
								type="button"
								onClick={() => p.setTimer(pauseTimer(t, Date.now()))}
								className={`${chip} bg-white/10`}
							>
								<Pause className="size-4" aria-hidden="true" />
								Pause
							</button>
						)}
						<button
							type="button"
							onClick={() => p.setTimer(null)}
							className={`${chip} bg-white/10`}
						>
							<RotateCcw className="size-4" aria-hidden="true" />
							Reset
						</button>
					</div>
				) : (
					<div className="flex gap-2">
						<label htmlFor="timer-min" className="sr-only">
							Minutes
						</label>
						<input
							id="timer-min"
							type="number"
							min={1}
							max={180}
							value={tMin}
							onChange={(e) => setTMin(e.target.value)}
							className={`${field} w-24`}
						/>
						<button
							type="button"
							onClick={() =>
								p.setTimer(startTimer(Number(tMin) || 35, Date.now()))
							}
							className={`${chip} bg-[#016E82]`}
						>
							<Play className="size-4" aria-hidden="true" />
							Start {Number(tMin) || 35} min
						</button>
					</div>
				)}
			</Section>

			<Section icon={Sparkles} title="Props (on top of everything)">
				<label className="flex min-h-11 items-center gap-3 text-sm">
					<input
						type="checkbox"
						checked={p.logoBug}
						onChange={(e) => p.setLogoBug(e.target.checked)}
						className="size-5"
					/>
					Small logo in the corner
				</label>
				{p.props.length ? (
					<div className="grid grid-cols-2 gap-2">
						{p.props.map((b) => {
							const on = p.activeProps.includes(b.id);
							return (
								<button
									key={b.id}
									type="button"
									onClick={() => p.toggleProp(b.id)}
									aria-pressed={on}
									className={`overflow-hidden rounded-xl border-2 text-left text-xs ${on ? "border-[#F26B4F]" : "border-transparent bg-white/5"}`}
								>
									<div className="aspect-video bg-[repeating-conic-gradient(#333_0_25%,#222_0_50%)] bg-[length:16px_16px]">
										{b.url && b.kind === "image" ? (
											// biome-ignore lint/performance/noImgElement: signed storage link
											<img
												src={b.url}
												alt=""
												className="size-full object-contain"
											/>
										) : null}
									</div>
									<span className="block truncate px-2 py-1">
										{on ? "On · " : ""}
										{b.name}
									</span>
								</button>
							);
						})}
					</div>
				) : (
					<p className="text-white/55 text-xs">
						Add see-through PNG pictures (a "Welcome" banner, "Give at …") to
						the Props folder in the Media library.
					</p>
				)}
			</Section>
		</div>
	);
}
