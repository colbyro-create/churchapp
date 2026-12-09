// Round photo, or initials when there's no photo. `url` is a short-lived
// signed link made on the server. Initials get a brand color picked from
// the letters, so the same person always gets the same color.

const AVATAR_COLORS = [
	"bg-hc-teal text-hc-deep",
	"bg-hc-coral text-hc-deep",
	"bg-hc-sun text-hc-deep",
	"bg-hc-teal-dark text-white",
	"bg-hc-sage text-hc-deep",
	"bg-hc-plum text-white",
];

export function avatarColor(initials: string): string {
	let n = 0;
	for (const ch of initials) n = (n * 31 + ch.charCodeAt(0)) % 997;
	return AVATAR_COLORS[n % AVATAR_COLORS.length];
}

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
			className={`grid shrink-0 place-items-center rounded-full font-bold font-heading ${avatarColor(initials)} ${className}`}
		>
			{initials}
		</span>
	);
}
