// Heart City Present themes (docs/07 § 127): one saved look per slide kind,
// so every lyric, verse and sermon point looks the same and volunteers
// can't make a messy slide. Pure.

export const THEME_KINDS = ["lyrics", "scripture", "words"] as const;
export type ThemeKind = (typeof THEME_KINDS)[number];
export const THEME_KIND_LABEL: Record<ThemeKind, string> = {
	lyrics: "Song lyrics",
	scripture: "Scripture",
	words: "Sermon points & other words",
};

export const PLACES = ["middle", "lower", "top"] as const;
export const SHADES = ["shadow", "band", "none"] as const;
export const FONTS = ["heading", "body", "serif"] as const;
export type Place = (typeof PLACES)[number];
export type Shade = (typeof SHADES)[number];
export type Font = (typeof FONTS)[number];

export const PLACE_LABEL: Record<Place, string> = {
	middle: "Middle of the screen",
	lower: "Lower third",
	top: "Top",
};
export const SHADE_LABEL: Record<Shade, string> = {
	shadow: "Soft shadow",
	band: "Dark band behind the words",
	none: "No shading",
};
export const FONT_LABEL: Record<Font, string> = {
	heading: "Montserrat (bold)",
	body: "Inter (clean)",
	serif: "Source Serif (italic)",
};

export type Theme = {
	/** Text size, 70–140 (% of the automatic size). */
	size: number;
	place: Place;
	shade: Shade;
	font: Font;
	caps: boolean;
};
export type Themes = Record<ThemeKind, Theme>;

export const DEFAULT_THEMES: Themes = {
	lyrics: {
		size: 100,
		place: "middle",
		shade: "shadow",
		font: "heading",
		caps: false,
	},
	scripture: {
		size: 90,
		place: "middle",
		shade: "shadow",
		font: "serif",
		caps: false,
	},
	words: {
		size: 100,
		place: "middle",
		shade: "band",
		font: "heading",
		caps: false,
	},
};

function pick<T extends string>(v: unknown, list: readonly T[], d: T): T {
	return typeof v === "string" && (list as readonly string[]).includes(v)
		? (v as T)
		: d;
}

/** Saved JSON → full, safe themes (anything odd falls back to default). */
export function normalizeThemes(raw: unknown): Themes {
	const src =
		raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
	const out = {} as Themes;
	for (const k of THEME_KINDS) {
		const d = DEFAULT_THEMES[k];
		const t =
			src[k] && typeof src[k] === "object"
				? (src[k] as Record<string, unknown>)
				: {};
		const size = Number(t.size);
		out[k] = {
			size: Number.isFinite(size)
				? Math.min(140, Math.max(70, Math.round(size)))
				: d.size,
			place: pick(t.place, PLACES, d.place),
			shade: pick(t.shade, SHADES, d.shade),
			font: pick(t.font, FONTS, d.font),
			caps: typeof t.caps === "boolean" ? t.caps : d.caps,
		};
	}
	return out;
}

/** Which theme a cue uses. */
export function themeKindFor(cueKind: string | null): ThemeKind {
	return cueKind === "song"
		? "lyrics"
		: cueKind === "scripture"
			? "scripture"
			: "words";
}
