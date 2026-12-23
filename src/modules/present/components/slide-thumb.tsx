// A small 16:9 slide picture used in the leader app (docs/07 § 125).
import type { Backdrop } from "../deck";
import type { Slide } from "../slides";

export function SlideThumb({
	slide,
	backdrop,
	className = "",
}: {
	slide: Slide;
	backdrop?: Backdrop | null;
	className?: string;
}) {
	return (
		<div
			className={`relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-lg bg-[#0B2E36] p-2 text-center text-white ${className}`}
		>
			{backdrop?.url && backdrop.kind === "image" ? (
				// biome-ignore lint/performance/noImgElement: signed storage link
				<img
					src={backdrop.url}
					alt=""
					className="absolute inset-0 size-full object-cover opacity-80"
				/>
			) : null}
			{backdrop?.url && backdrop.kind === "video" ? (
				<video
					src={backdrop.url}
					muted
					playsInline
					preload="metadata"
					className="absolute inset-0 size-full object-cover opacity-80"
				/>
			) : null}
			<div className="relative">
				<p className="whitespace-pre-line font-semibold text-[11px] leading-tight [text-shadow:0_1px_3px_rgba(0,0,0,.8)]">
					{slide.text}
				</p>
				{slide.caption ? (
					<p className="mt-1 text-[9px] opacity-80">{slide.caption}</p>
				) : null}
			</div>
			{slide.label ? (
				<span className="absolute top-1 left-1 rounded bg-black/50 px-1 text-[9px]">
					{slide.label}
				</span>
			) : null}
		</div>
	);
}
