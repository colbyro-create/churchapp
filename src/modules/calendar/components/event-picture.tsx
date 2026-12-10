// An event's picture (docs/07 § 36), cropped 16:9. Only shown when a leader
// added one; events without a picture keep the plain date-block look.

export function EventPicture({
	src,
	className = "",
}: {
	/** Short-lived signed storage link. */
	src: string;
	className?: string;
}) {
	return (
		// biome-ignore lint/performance/noImgElement: short-lived signed storage links can't go through next/image.
		<img
			src={src}
			alt=""
			loading="lazy"
			className={`aspect-video w-full object-cover ${className}`}
		/>
	);
}
