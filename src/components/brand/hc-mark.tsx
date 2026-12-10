// The Heart City "HC" mark (Brand Collection, Dec 2026), drawn as an inline
// SVG so it takes the current text color. Brand rules: teal on Deep Water,
// white on Teal, Deep Water on Coral / Sunshine / Sand / White.

export const HC_PATH =
	"M 98.94 5.91 L 142.2 5.91 L 43.78 276.3 L 0.51 276.3 Z M 100.34 117.85 L 183.62 117.85 L 167.89 161.11 L 84.61 161.11 Z M 223.32 5.91 L 266.58 5.91 L 193.74 206 C 188.28 220.93 196.01 233.04 210.94 233.04 C 225.86 233.04 242.35 220.93 247.81 206 L 287.19 97.84 C 308.82 38.36 360.46 0.5 409.13 0.5 C 457.8 0.5 481.49 27.54 466.73 68.1 L 451.58 109.74 L 408.32 109.74 L 422.11 71.88 C 428.76 53.5 416.11 43.76 397.72 43.76 C 371.76 43.76 344.24 59.99 330.45 97.84 L 291.08 206 C 276.96 244.83 234.03 276.3 195.2 276.3 C 156.37 276.3 136.36 244.83 150.47 206 Z M 288 270.89 C 315.63 263.32 346.83 234.12 376.2 227.63 L 416.22 227.63 L 408.38 249.26 C 403.62 262.24 390.74 270.89 375.6 270.89 Z";

export function HcMark({
	className,
	title = "Heart City Church",
}: {
	className?: string;
	/** Accessible name. Pass "" when the mark sits next to visible text. */
	title?: string;
}) {
	if (!title) {
		return (
			<svg viewBox="0 0 472 277" className={className} aria-hidden="true">
				<path fill="currentColor" d={HC_PATH} />
			</svg>
		);
	}
	return (
		<svg viewBox="0 0 472 277" className={className} role="img">
			<title>{title}</title>
			<path fill="currentColor" d={HC_PATH} />
		</svg>
	);
}

/** Horizontal lockup: mark + "heart city church" wordmark (Montserrat). */
export function HcLogo({
	className,
	markClassName = "h-7 w-auto text-hc-teal",
}: {
	className?: string;
	markClassName?: string;
}) {
	return (
		<span className={`inline-flex items-center gap-3 ${className ?? ""}`}>
			<HcMark className={markClassName} title="" />
			<span className="font-heading text-xl lowercase tracking-tight">
				<span className="font-extrabold">heart city</span>{" "}
				<span className="font-normal">church</span>
			</span>
			<span className="sr-only">Heart City Church</span>
		</span>
	);
}
