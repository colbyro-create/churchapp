"use client";

// The Sunday card's countdown (docs/07 § 90): days / hours / minutes until
// the service, ticking every 20 s; "Live now" once it starts.

import { useEffect, useState } from "react";
import { countdownParts, LIVE_WINDOW_MS } from "../home-rules";

export function Countdown({ startsAt }: { startsAt: string }) {
	const target = new Date(startsAt);
	const [now, setNow] = useState<Date | null>(null);
	useEffect(() => {
		setNow(new Date());
		const id = window.setInterval(() => setNow(new Date()), 20000);
		return () => window.clearInterval(id);
	}, []);
	const at = now ?? new Date(target.getTime() - 1);
	const parts = countdownParts(target, at);
	if (!parts) {
		const live = at.getTime() - target.getTime() < LIVE_WINDOW_MS;
		return live ? (
			<p className="flex h-14 items-center gap-2 font-extrabold font-heading text-xl">
				<span className="size-3 animate-pulse rounded-full bg-hc-coral" />
				Live now
			</p>
		) : null;
	}
	const boxes = [
		[parts.days, parts.days === 1 ? "day" : "days"],
		[parts.hours, parts.hours === 1 ? "hour" : "hours"],
		[parts.minutes, "min"],
	] as const;
	return (
		<div
			className="grid max-w-md grid-cols-3 gap-2"
			role="timer"
			aria-label={`${parts.days} days, ${parts.hours} hours, ${parts.minutes} minutes to go`}
		>
			{boxes.map(([n, label]) => (
				<div
					key={label}
					className="rounded-2xl bg-black/30 py-2 text-center backdrop-blur-sm"
				>
					<span className="block font-extrabold font-heading text-2xl leading-none tabular-nums">
						{now ? n : "–"}
					</span>
					<span className="mt-1 block font-semibold text-[0.7rem] text-white/80">
						{label}
					</span>
				</div>
			))}
		</div>
	);
}
