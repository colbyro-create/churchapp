"use client";
// Phone remote (docs/07 § 127): what's on screen, what's next, big Back /
// Next, and Words / Logo / Black. Talks to the Present computer over the
// internet (about a second behind).

import {
	ArrowLeft,
	ArrowRight,
	CircleOff,
	Eraser,
	Type,
	Wifi,
	WifiOff,
} from "lucide-react";
import Link from "next/link";
import { HcMark } from "@/components/brand/hc-mark";
import { EMPTY_FRAME } from "../frame";
import { TimerBadge } from "./overlays";
import { useRemote } from "./use-remote";

const btn =
	"inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition-colors active:scale-[.98]";

export function RemoteView({
	planId,
	title,
}: {
	planId: string;
	title: string;
}) {
	const { view, connected, send } = useRemote(planId);
	const f = view?.frame ?? EMPTY_FRAME;
	const showing =
		f.mode === "black"
			? "Screen is black"
			: f.mode === "logo"
				? "Logo on screen"
				: f.showing
					? f.showing.kind === "loop"
						? "Announcements playing"
						: f.showing.media.name
					: (f.slide?.text ?? "");
	return (
		<div className="flex min-h-dvh flex-col gap-3 bg-[#0b0f12] p-3 pb-[max(env(safe-area-inset-bottom),12px)] text-white">
			<header className="flex items-center gap-2">
				<Link
					href="/present"
					className="inline-flex size-11 items-center justify-center rounded-full hover:bg-white/10"
					aria-label="All services"
				>
					<HcMark className="h-5 w-auto text-[#0197B2]" title="" />
				</Link>
				<p className="min-w-0 flex-1 truncate font-semibold">{title}</p>
				<TimerBadge frame={f} size="1rem" />
				<span
					className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ${connected ? "bg-emerald-500/15 text-emerald-300" : "bg-[#F5B841]/20 text-[#F5B841]"}`}
				>
					{connected ? (
						<Wifi className="size-3.5" aria-hidden="true" />
					) : (
						<WifiOff className="size-3.5" aria-hidden="true" />
					)}
					{connected ? "On" : "Not connected"}
				</span>
			</header>
			<section className="rounded-2xl bg-white/5 p-4">
				<p className="font-semibold text-[#F26B4F] text-xs uppercase tracking-wide">
					On screen{f.cueTitle ? ` · ${f.cueTitle}` : ""}
				</p>
				<p className="mt-1 whitespace-pre-line font-bold font-heading text-xl leading-snug">
					{showing || "—"}
				</p>
			</section>
			<section className="rounded-2xl bg-white/5 p-4">
				<p className="font-semibold text-white/55 text-xs uppercase tracking-wide">
					Next{f.nextTitle ? ` · ${f.nextTitle}` : ""}
				</p>
				<p className="mt-1 whitespace-pre-line text-white/75">
					{f.next?.text ?? (f.nextTitle ? "" : "End of the service")}
				</p>
			</section>
			<div className="mt-auto grid grid-cols-3 gap-2">
				{(
					[
						["live", "Words", Type],
						["clear", "Clear", Eraser],
						["black", "Black", CircleOff],
					] as const
				).map(([m, label, Icon]) => (
					<button
						key={m}
						type="button"
						onClick={() =>
							send({
								kind: "mode",
								mode: f.mode === m && m !== "live" ? "live" : m,
							})
						}
						aria-pressed={f.mode === m}
						className={`${btn} min-h-14 ${f.mode === m ? "bg-[#F5B841] text-black" : "bg-white/10"}`}
					>
						<Icon className="size-4" aria-hidden="true" />
						{label}
					</button>
				))}
				<button
					type="button"
					onClick={() =>
						send({ kind: "mode", mode: f.mode === "logo" ? "live" : "logo" })
					}
					aria-pressed={f.mode === "logo"}
					className={`${btn} col-span-3 min-h-12 ${f.mode === "logo" ? "bg-[#F5B841] text-black" : "bg-white/10"}`}
				>
					<HcMark className="h-4 w-auto" title="" />
					Logo
				</button>
			</div>
			<div className="grid grid-cols-[1fr_1.6fr] gap-2">
				<button
					type="button"
					onClick={() => send({ kind: "back" })}
					className={`${btn} min-h-24 bg-white/10 text-xl`}
				>
					<ArrowLeft className="size-6" aria-hidden="true" />
					Back
				</button>
				<button
					type="button"
					onClick={() => send({ kind: "next" })}
					className={`${btn} min-h-24 bg-[#016E82] text-2xl`}
				>
					Next
					<ArrowRight className="size-7" aria-hidden="true" />
				</button>
			</div>
		</div>
	);
}
