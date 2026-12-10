// An event's graphic (docs/07 § 36): the uploaded picture when there is one,
// otherwise a branded stand-in made from the calendar color (color → Deep
// Water, with a large faint HC mark) so every event still has artwork.

import { HcMark } from "@/components/brand/hc-mark";

export function EventArt({
	src,
	color,
	name,
	showName = false,
	className = "",
}: {
	/** Signed picture link, or null for the stand-in. */
	src: string | null | undefined;
	color: string;
	name: string;
	/** Print the name on the stand-in (big cards only). */
	showName?: boolean;
	className?: string;
}) {
	if (src) {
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
	return (
		<span
			aria-hidden="true"
			className={`relative flex aspect-video w-full items-end overflow-hidden ${className}`}
			style={{
				background: `linear-gradient(135deg, ${color} 0%, color-mix(in oklab, ${color} 45%, #0b2e36) 70%, #0b2e36 100%)`,
			}}
		>
			<HcMark
				title=""
				className="-right-[12%] -bottom-[18%] absolute h-[95%] w-auto text-white/15"
			/>
			{showName ? (
				<span className="relative line-clamp-3 p-4 font-extrabold font-heading text-white text-xl leading-tight drop-shadow-sm">
					{name}
				</span>
			) : null}
		</span>
	);
}
