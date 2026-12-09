// Round photo, or initials when there's no photo. `url` is a short-lived
// signed link made on the server.
export function PersonAvatar({
	url,
	initials,
	className = "size-9 text-xs",
}: {
	url: string | null;
	initials: string;
	className?: string;
}) {
	if (url) {
		return (
			// biome-ignore lint/performance/noImgElement: signed, expiring storage link — not an optimisable static asset
			<img
				src={url}
				alt=""
				className={`shrink-0 rounded-full object-cover ${className}`}
			/>
		);
	}
	return (
		<span
			aria-hidden
			className={`grid shrink-0 place-items-center rounded-full bg-primary/15 font-semibold text-primary ${className}`}
		>
			{initials}
		</span>
	);
}
