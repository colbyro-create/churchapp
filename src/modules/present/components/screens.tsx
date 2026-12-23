"use client";
// The two outputs of Heart City Present (docs/07 § 125). Sizes use
// container units (cqw) so the same drawing works full screen on the
// projector and as a small preview on the operator screen.

import { useEffect, useState } from "react";
import { HcMark } from "@/components/brand/hc-mark";
import { type Frame, fitClass } from "../frame";

const FIT: Record<ReturnType<typeof fitClass>, string> = {
	xl: "6.4cqw",
	lg: "5.2cqw",
	md: "4.2cqw",
	sm: "3.3cqw",
};

function Backdrop({ frame, preview }: { frame: Frame; preview?: boolean }) {
	const b = frame.backdrop;
	if (!b?.url || frame.mode === "black" || frame.mode === "logo") return null;
	if (b.kind === "video") {
		return (
			<video
				key={b.id}
				src={b.url}
				muted
				loop
				autoPlay={!preview}
				playsInline
				preload="auto"
				className="absolute inset-0 size-full object-cover"
			/>
		);
	}
	return (
		// biome-ignore lint/performance/noImgElement: signed storage link
		<img
			key={b.id}
			src={b.url}
			alt=""
			className="absolute inset-0 size-full object-cover"
		/>
	);
}

function Logo() {
	return (
		<div className="absolute inset-0 flex items-center justify-center bg-[#0B2E36]">
			{/* Brand rule: teal mark on Deep Water. */}
			<div className="text-[#0197B2]" style={{ width: "30cqw" }}>
				<HcMark className="w-full" />
			</div>
		</div>
	);
}

/** Congregation projector: backdrop + big centred words. */
export function ProjectorScreen({
	frame,
	preview,
}: {
	frame: Frame;
	preview?: boolean;
}) {
	const words = frame.mode === "live" ? frame.slide : null;
	return (
		<div
			className="relative size-full overflow-hidden bg-black text-white"
			style={{ containerType: "size" }}
		>
			<Backdrop frame={frame} preview={preview} />
			{frame.mode === "logo" ? <Logo /> : null}
			{words ? (
				<div
					key={frame.seq}
					className="hc-present-fade absolute inset-0 flex flex-col items-center justify-center text-center"
					style={{ padding: "6cqh 7cqw" }}
				>
					<p
						className="whitespace-pre-line font-bold font-heading"
						style={{
							fontSize: FIT[fitClass(words.text)],
							lineHeight: 1.22,
							textShadow: "0 0.25cqw 1.2cqw rgba(0,0,0,.85)",
						}}
					>
						{words.text}
					</p>
					{words.caption ? (
						<p
							className="font-semibold opacity-90"
							style={{
								fontSize: "2.4cqw",
								marginTop: "2.5cqh",
								textShadow: "0 0.2cqw 0.8cqw rgba(0,0,0,.85)",
							}}
						>
							{words.caption}
						</p>
					) : null}
				</div>
			) : null}
			{frame.mode === "live" && frame.credit ? (
				<p
					className="absolute inset-x-0 text-center opacity-80"
					style={{
						bottom: "2.5cqh",
						fontSize: "1.3cqw",
						textShadow: "0 0.1cqw 0.5cqw rgba(0,0,0,.9)",
					}}
				>
					{frame.credit}
				</p>
			) : null}
		</div>
	);
}

function Clock() {
	const [now, setNow] = useState<Date | null>(null);
	useEffect(() => {
		setNow(new Date());
		const t = setInterval(() => setNow(new Date()), 1000);
		return () => clearInterval(t);
	}, []);
	return (
		<span className="tabular-nums">
			{now
				? now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
				: ""}
		</span>
	);
}

/** Back wall for the singers: words now, what's next, band note, clock. */
export function StageScreen({ frame }: { frame: Frame }) {
	const now = frame.mode === "black" ? null : frame.slide;
	return (
		<div
			className="relative flex size-full flex-col overflow-hidden bg-black text-white"
			style={{ containerType: "size", padding: "2.5cqh 3cqw", gap: "2cqh" }}
		>
			<div
				className="flex items-center justify-between gap-4 text-white/70"
				style={{ fontSize: "2.2cqw" }}
			>
				<span className="min-w-0 truncate font-semibold text-white">
					{frame.cueTitle ?? "Heart City Present"}
					{frame.slide?.label ? (
						<span className="font-normal text-white/60">
							{" "}
							· {frame.slide.label}
						</span>
					) : null}
				</span>
				<span className="shrink-0 font-semibold text-white">
					<Clock />
				</span>
			</div>
			{frame.stageNote ? (
				<p
					className="rounded-lg bg-[#F26B4F] font-semibold text-white"
					style={{ fontSize: "2.2cqw", padding: "0.8cqh 1.5cqw" }}
				>
					{frame.stageNote}
				</p>
			) : null}
			<div className="flex min-h-0 flex-[3] items-center">
				<p
					className="whitespace-pre-line font-bold font-heading"
					style={{ fontSize: now ? "5cqw" : "3cqw", lineHeight: 1.18 }}
				>
					{now?.text ??
						(frame.mode === "black"
							? "Screen is black"
							: frame.mode === "logo"
								? "Logo on screen"
								: "—")}
				</p>
			</div>
			<div
				className="flex min-h-0 flex-[2] flex-col border-white/20 border-t"
				style={{ paddingTop: "1.5cqh", gap: "1cqh" }}
			>
				<span
					className="font-bold text-[#F5B841] uppercase tracking-wide"
					style={{ fontSize: "1.8cqw" }}
				>
					Next{frame.nextTitle ? ` · ${frame.nextTitle}` : ""}
					{frame.next?.label ? ` · ${frame.next.label}` : ""}
				</span>
				<p
					className="whitespace-pre-line text-white/75"
					style={{ fontSize: "3.4cqw", lineHeight: 1.2 }}
				>
					{frame.next?.text ?? (frame.nextTitle ? "" : "End of the service")}
				</p>
			</div>
		</div>
	);
}
