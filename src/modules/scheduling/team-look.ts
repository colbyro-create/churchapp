// Team look for the members app Serving page (docs/07 § 88): each serve
// team can have one of our built-in icons and a brand colour, or its own
// uploaded logo. Pure — shared by the server and the pickers.

/** Built-in icons, in the order the picker shows them. */
export const TEAM_ICONS = [
	{ key: "kids", label: "Kids" },
	{ key: "baby", label: "Nursery" },
	{ key: "ushers", label: "Ushers" },
	{ key: "greeters", label: "Greeters" },
	{ key: "hospitality", label: "Hospitality" },
	{ key: "coffee", label: "Coffee" },
	{ key: "parking", label: "Parking" },
	{ key: "worship", label: "Worship" },
	{ key: "vocals", label: "Vocals" },
	{ key: "band", label: "Band" },
	{ key: "drums", label: "Drums" },
	{ key: "sound", label: "Sound" },
	{ key: "lights", label: "Lights" },
	{ key: "slides", label: "Slides" },
	{ key: "camera", label: "Camera" },
	{ key: "prayer", label: "Prayer" },
	{ key: "teaching", label: "Teaching" },
	{ key: "youth", label: "Youth" },
	{ key: "safety", label: "Safety" },
	{ key: "food", label: "Food" },
	{ key: "cleaning", label: "Cleaning" },
	{ key: "setup", label: "Setup" },
	{ key: "outreach", label: "Outreach" },
	{ key: "welcome", label: "Welcome" },
	{ key: "care", label: "Care" },
	{ key: "media", label: "Media" },
	{ key: "art", label: "Art" },
	{ key: "team", label: "Team" },
] as const;

export type TeamIconKey = (typeof TEAM_ICONS)[number]["key"];

/** Brand colours (with the text colour that reads on each). */
export const TEAM_COLORS = [
	{ key: "teal", label: "Teal", bg: "#0197B2", fg: "#FFFFFF" },
	{ key: "coral", label: "Coral", bg: "#F26B4F", fg: "#FFFFFF" },
	{ key: "sun", label: "Sunshine", bg: "#F5B841", fg: "#0B2E36" },
	{ key: "deep", label: "Deep Water", bg: "#0B2E36", fg: "#FFFFFF" },
	{ key: "sage", label: "Sage", bg: "#6E9F6B", fg: "#FFFFFF" },
	{ key: "plum", label: "Plum", bg: "#8A5A9E", fg: "#FFFFFF" },
] as const;

export type TeamColorKey = (typeof TEAM_COLORS)[number]["key"];

const ICON_KEYS = new Set<string>(TEAM_ICONS.map((i) => i.key));
const COLOR_KEYS = new Set<string>(TEAM_COLORS.map((c) => c.key));

export const isTeamIcon = (v: unknown): v is TeamIconKey =>
	typeof v === "string" && ICON_KEYS.has(v);
export const isTeamColor = (v: unknown): v is TeamColorKey =>
	typeof v === "string" && COLOR_KEYS.has(v);

export type TeamLook = {
	/** Built-in icon, or null to show the team's first letter. */
	icon: TeamIconKey | null;
	letter: string;
	color: (typeof TEAM_COLORS)[number];
};

/** Same name → same colour, so teams without a choice still look different. */
function colorFromName(name: string): (typeof TEAM_COLORS)[number] {
	let h = 0;
	for (const ch of name) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
	return TEAM_COLORS[h % TEAM_COLORS.length];
}

/** What a team's badge shows. Unknown saved values fall back quietly. */
export function teamLook(t: {
	name: string;
	icon?: string | null;
	color?: string | null;
}): TeamLook {
	const letter = (t.name.trim()[0] ?? "?").toUpperCase();
	const color = isTeamColor(t.color)
		? (TEAM_COLORS.find((c) => c.key === t.color) ?? colorFromName(t.name))
		: colorFromName(t.name);
	return { icon: isTeamIcon(t.icon) ? t.icon : null, letter, color };
}
