// Installable-app (PWA) settings for the two apps (docs/07 § 3.1 / § 33).
// Pure: the manifest route and icon route both read from here.

export const ICON_SIZES = [180, 192, 512] as const;
export type IconSize = (typeof ICON_SIZES)[number];
export type PwaApp = "leaders" | "my";

export function parseIconFile(
	file: string,
): { app: PwaApp; size: IconSize } | null {
	const m = /^(leaders|my)-(\d+)\.png$/.exec(file);
	if (!m) return null;
	const size = Number(m[2]);
	if (!(ICON_SIZES as readonly number[]).includes(size)) return null;
	return { app: m[1] as PwaApp, size: size as IconSize };
}

export function parseManifestFile(file: string): PwaApp | null {
	const m = /^(leaders|my)\.webmanifest$/.exec(file);
	return m ? (m[1] as PwaApp) : null;
}

export type WebManifest = {
	id: string;
	name: string;
	short_name: string;
	description: string;
	start_url: string;
	scope: string;
	display: "standalone";
	background_color: string;
	theme_color: string;
	icons: Array<{
		src: string;
		sizes: string;
		type: "image/png";
		purpose: "any" | "maskable";
	}>;
};

export function manifestFor(app: PwaApp): WebManifest {
	const leaders = app === "leaders";
	const icons = ([192, 512] as const).flatMap((size) =>
		(["any", "maskable"] as const).map((purpose) => ({
			src: `/icons/${app}-${size}.png`,
			sizes: `${size}x${size}`,
			type: "image/png" as const,
			purpose,
		})),
	);
	return leaders
		? {
				id: "/",
				name: "Heart City Leaders",
				short_name: "HC Leaders",
				description: "People, calendar, sign-ups and services for leaders.",
				start_url: "/",
				scope: "/",
				display: "standalone",
				background_color: "#F26B4F",
				theme_color: "#0B2E36",
				icons,
			}
		: {
				id: "/my",
				name: "Heart City Church",
				short_name: "Heart City",
				description:
					"Sermons, giving, events and serving at Heart City Church.",
				start_url: "/my",
				scope: "/my",
				display: "standalone",
				background_color: "#0B2E36",
				theme_color: "#0197B2",
				icons,
			};
}
