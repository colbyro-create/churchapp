"use client";
// Heart City Present overlays (docs/07 § 127): props, corner logo,
// countdown and the message bar — drawn over whatever the projector shows.

import { useEffect, useState } from "react";
import { HcMark } from "@/components/brand/hc-mark";
import type { Frame } from "../frame";
import { countdownLeft, signedClock, timerLeft, timerTone } from "../overlays";

/** Re-renders every `ms` while `on`. Null before mount (no SSR mismatch). */
export function useNow(on = true, ms = 250): number | null {
	const [now, setNow] = useState<number | null>(null);
	useEffect(() => {
		if (!on) return;
		setNow(Date.now());
		const t = setInterval(() => setNow(Date.now()), ms);
		return () => clearInterval(t);
	}, [on, ms]);
	return now;
}

export const TONE_BG = {
	ok: "#0197B2",
	soon: "#F5B841",
	over: "#F26B4F",
} as const;

export function ProjectorOverlays({ frame }: { frame: Frame }) {
	const now = useNow(!!frame.countdown);
	if (frame.mode === "black") return null;
	const cd = frame.countdown;
	const left = cd && now !== null ? countdownLeft(cd, now) : null;
	return (
		<>
			{frame.props.map((p) =>
				p.url ? (
					// biome-ignore lint/performance/noImgElement: signed storage link
					<img
						key={p.id}
						src={p.url}
						alt=""
						className="pointer-events-none absolute inset-0 size-full object-contain"
					/>
				) : null,
			)}
			{frame.logoBug && frame.mode !== "logo" ? (
				<div
					className="pointer-events-none absolute text-white/85"
					style={{ right: "2.5cqw", bottom: "3cqh", width: "6cqw" }}
				>
					<HcMark className="w-full drop-shadow" />
				</div>
			) : null}
			{cd && left !== null ? (
				cd.style === "big" ? (
					<div className="absolute inset-0 flex flex-col items-center justify-center bg-black/35 text-center">
						{cd.label ? (
							<p
								className="font-bold font-heading"
								style={{
									fontSize: "3.4cqw",
									textShadow: "0 0.2cqw 1cqw rgba(0,0,0,.8)",
								}}
							>
								{cd.label}
							</p>
						) : null}
						<p
							className="font-bold font-heading tabular-nums"
							style={{
								fontSize: "16cqw",
								lineHeight: 1,
								textShadow: "0 0.4cqw 2cqw rgba(0,0,0,.8)",
							}}
						>
							{signedClock(left)}
						</p>
					</div>
				) : (
					<div
						className="absolute rounded-[1cqw] bg-black/60 font-bold font-heading tabular-nums"
						style={{
							right: "2.5cqw",
							top: "3cqh",
							padding: "0.8cqh 1.6cqw",
							fontSize: "3cqw",
						}}
					>
						{cd.label ? (
							<span
								className="mr-[1cqw] font-semibold"
								style={{ fontSize: "1.6cqw" }}
							>
								{cd.label}
							</span>
						) : null}
						{signedClock(left)}
					</div>
				)
			) : null}
			{frame.message ? (
				<div
					key={frame.message.key}
					className="hc-present-fade absolute inset-x-0 bottom-0 bg-[#0B2E36]/92 text-center font-bold font-heading"
					style={{ padding: "1.6cqh 3cqw", fontSize: "2.8cqw" }}
				>
					{frame.message.text}
				</div>
			) : null}
		</>
	);
}

/** The preacher's timer, coloured teal → sunshine → coral. */
export function TimerBadge({
	frame,
	size = "2.6cqw",
}: {
	frame: Frame;
	size?: string;
}) {
	const t = frame.timer;
	const now = useNow(!!t);
	if (!t || now === null) return null;
	const left = timerLeft(t, now);
	const tone = timerTone(left);
	return (
		<span
			className="rounded-lg font-bold tabular-nums"
			style={{
				background: TONE_BG[tone],
				color: tone === "soon" ? "#0B2E36" : "#fff",
				fontSize: size,
				padding: "0.3em 0.6em",
			}}
		>
			{signedClock(left)}
			{t.endsAt === null ? " ❚❚" : ""}
		</span>
	);
}
