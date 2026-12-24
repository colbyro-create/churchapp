// A backdrop picture/video preview (docs/07 § 125).
import type { Backdrop } from "../deck";

export function BackdropPreview({
	b,
	className = "",
	play = true,
}: {
	b: Pick<Backdrop, "url" | "kind" | "name">;
	className?: string;
	/** Loop silently in the preview (backdrops). Off = first frame only. */
	play?: boolean;
}) {
	return (
		<div
			className={`relative aspect-video w-full overflow-hidden rounded-xl bg-[#0B2E36] ${className}`}
		>
			{b.url && b.kind === "image" ? (
				// biome-ignore lint/performance/noImgElement: signed storage link
				<img src={b.url} alt="" className="size-full object-cover" />
			) : null}
			{b.url && b.kind === "video" ? (
				<video
					src={b.url}
					muted
					loop={play}
					autoPlay={play}
					playsInline
					preload="metadata"
					className="size-full object-cover"
				/>
			) : null}
			{b.kind === "video" ? (
				<span className="absolute top-2 left-2 rounded-full bg-black/60 px-2 py-0.5 font-medium text-white text-xs">
					{play ? "Motion" : "Video"}
				</span>
			) : null}
		</div>
	);
}
