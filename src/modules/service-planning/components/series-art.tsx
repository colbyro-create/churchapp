// Series art box (docs/07 § 62): the picture, or the title on a plain tile.
export function SeriesArt({
	url,
	title,
	className = "",
}: {
	url: string | null | undefined;
	title: string | null;
	className?: string;
}) {
	return (
		<span
			className={`block aspect-video overflow-hidden rounded-xl bg-hc-deep text-white ring-1 ring-border ${className}`}
		>
			{url ? (
				// biome-ignore lint/performance/noImgElement: signed, short-lived link.
				<img src={url} alt="" className="size-full object-cover" />
			) : (
				<span className="flex size-full items-center justify-center p-2 text-center font-extrabold font-heading text-sm leading-tight">
					{title ?? ""}
				</span>
			)}
		</span>
	);
}
