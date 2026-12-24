// Heart City Present media library (docs/07 § 126). Pure.

export type FolderKind =
	| "backdrops"
	| "announcements"
	| "graphics"
	| "videos"
	| "custom"
	| "props";

/** The four folders every church has. Made on first use, fixed ids. */
export const BUILT_IN_FOLDERS: {
	id: string;
	name: string;
	kind: Exclude<FolderKind, "custom">;
	sortOrder: number;
}[] = [
	{
		id: "folder-announcements",
		name: "Announcements",
		kind: "announcements",
		sortOrder: 1,
	},
	{ id: "folder-graphics", name: "Graphics", kind: "graphics", sortOrder: 2 },
	{ id: "folder-videos", name: "Videos", kind: "videos", sortOrder: 3 },
	{
		id: "folder-backdrops",
		name: "Backdrops",
		kind: "backdrops",
		sortOrder: 4,
	},
	{ id: "folder-props", name: "Props", kind: "props", sortOrder: 5 },
];
export const BACKDROPS_FOLDER = "folder-backdrops";
export const PROPS_FOLDER = "folder-props";
export const MAX_FOLDERS = 30;

/** What a video does when it reaches the end. */
export const VIDEO_ENDS = ["logo", "black", "hold", "loop"] as const;
export type VideoEnd = (typeof VIDEO_ENDS)[number];
export const VIDEO_END_LABEL: Record<VideoEnd, string> = {
	logo: "Go to the logo",
	black: "Go to black",
	hold: "Stay on the last frame",
	loop: "Play again (loop)",
};

/** Backdrops loop silently; everything else plays once with sound. */
export function playStyle(folderKind: FolderKind | null): {
	sound: boolean;
	end: VideoEnd;
} {
	return folderKind === "backdrops" || folderKind === null
		? { sound: false, end: "loop" }
		: { sound: true, end: "logo" };
}

/** Upload limit. Supabase Free allows 50 MB a file; raise with
 * PRESENT_MAX_UPLOAD_MB once the storage plan allows bigger files. */
export function maxUploadBytes(env: string | undefined): number {
	const n = Number.parseInt(env ?? "", 10);
	const mb = Number.isFinite(n) && n > 0 ? Math.min(n, 2000) : 50;
	return mb * 1024 * 1024;
}

/** Today in church time as "YYYY-MM-DD". */
export function churchToday(now: Date, timeZone: string): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(now);
}

/** "YYYY-MM-DD" of a DATE column (stored at UTC midnight). */
export function dateOnly(d: Date): string {
	return d.toISOString().slice(0, 10);
}

/** Announcements still running today, in order. */
export function activeAnnouncements<
	T extends { sortOrder: number; showUntil: Date | null },
>(rows: T[], today: string): T[] {
	return rows
		.filter((r) => !r.showUntil || dateOnly(r.showUntil) >= today)
		.sort((a, b) => a.sortOrder - b.sortOrder);
}

/** Move one id up or down a list; unchanged at the ends. */
export function moveInOrder(ids: string[], id: string, by: 1 | -1): string[] {
	const i = ids.indexOf(id);
	const j = i + by;
	if (i === -1 || j < 0 || j >= ids.length) return ids;
	const out = [...ids];
	[out[i], out[j]] = [out[j], out[i]];
	return out;
}

/** "1:05" from seconds. */
export function clockText(seconds: number): string {
	if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
	const s = Math.floor(seconds);
	const m = Math.floor(s / 60);
	const h = Math.floor(m / 60);
	const ss = String(s % 60).padStart(2, "0");
	return h ? `${h}:${String(m % 60).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
