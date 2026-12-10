// YouTube player in privacy-enhanced mode (youtube-nocookie.com: no
// tracking cookies until someone presses play).

import { isVideoId } from "../youtube";

export function VideoPlayer({ id, title }: { id: string; title: string }) {
	if (!isVideoId(id)) return null;
	return (
		<div className="relative aspect-video w-full overflow-hidden rounded-3xl bg-black shadow-lg">
			<iframe
				src={`https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&playsinline=1`}
				title={title}
				allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
				referrerPolicy="strict-origin-when-cross-origin"
				allowFullScreen
				className="absolute inset-0 size-full"
			/>
		</div>
	);
}

export function VideoThumb({
	id,
	className = "",
}: {
	id: string;
	className?: string;
}) {
	if (!isVideoId(id)) return null;
	return (
		// biome-ignore lint/performance/noImgElement: YouTube's own thumbnail CDN; not worth the image optimizer
		<img
			src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`}
			alt=""
			loading="lazy"
			className={`aspect-video w-full rounded-2xl bg-muted object-cover ${className}`}
		/>
	);
}
