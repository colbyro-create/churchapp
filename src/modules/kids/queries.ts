// Reads for kids take-home lessons (docs/07 § 139).
// - Parents (kids.read, everyone signed in): Ready weeks whose Sunday has come.
// - Leaders (kids.manage): every week, drafts included.
import "server-only";

import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { todayIn, type WeekStatus, weekStatus, ymdOf } from "./rules";

export type KidsWeekRow = {
	id: string;
	weekOf: string;
	title: string;
	bigIdea: string | null;
	ready: boolean;
	status: WeekStatus;
	itemCount: number;
};

export type KidsItem = {
	id: string;
	kind: "file" | "link";
	title: string;
	description: string | null;
	url: string | null;
	fileName: string | null;
	fileType: string | null;
	fileSize: number | null;
};

export type KidsWeekDetail = KidsWeekRow & {
	memoryVerse: string | null;
	verseRef: string | null;
	body: string;
	items: KidsItem[];
};

async function churchToday(): Promise<string> {
	const { timezone } = await getChurchPlace();
	return todayIn(timezone);
}

const asDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`);

const rowSelect = {
	id: true,
	weekOf: true,
	title: true,
	bigIdea: true,
	ready: true,
	_count: { select: { items: true } },
} as const;

function toRow(
	w: {
		id: string;
		weekOf: Date;
		title: string;
		bigIdea: string | null;
		ready: boolean;
		_count: { items: number };
	},
	today: string,
): KidsWeekRow {
	const weekOf = ymdOf(w.weekOf);
	return {
		id: w.id,
		weekOf,
		title: w.title,
		bigIdea: w.bigIdea,
		ready: w.ready,
		status: weekStatus(w.ready, weekOf, today),
		itemCount: w._count.items,
	};
}

/** Leader list: every week, newest first. */
export async function listKidsWeeksForLeaders(
	user: AppUser,
): Promise<{ today: string; weeks: KidsWeekRow[] }> {
	requirePermission(user, "kids.manage");
	const today = await churchToday();
	const rows = await db.kidsWeek.findMany({
		where: { deletedAt: null },
		orderBy: { weekOf: "desc" },
		take: 200,
		select: rowSelect,
	});
	return { today, weeks: rows.map((w) => toRow(w, today)) };
}

/** Parents' list: Ready weeks whose Sunday has come, newest first. */
export async function listKidsWeeksForParents(
	user: AppUser,
): Promise<{ today: string; weeks: KidsWeekRow[] }> {
	requirePermission(user, "kids.read");
	const today = await churchToday();
	const rows = await db.kidsWeek.findMany({
		where: { deletedAt: null, ready: true, weekOf: { lte: asDate(today) } },
		orderBy: { weekOf: "desc" },
		take: 104,
		select: rowSelect,
	});
	return { today, weeks: rows.map((w) => toRow(w, today)) };
}

/**
 * One week with its files and links. Parents get null for drafts and weeks
 * that haven't started; leaders with kids.manage can preview any week.
 */
export async function getKidsWeek(
	user: AppUser,
	id: string,
): Promise<KidsWeekDetail | null> {
	requirePermission(user, "kids.read");
	const today = await churchToday();
	const w = await db.kidsWeek.findFirst({
		where: { id, deletedAt: null },
		select: {
			...rowSelect,
			memoryVerse: true,
			verseRef: true,
			body: true,
			items: {
				orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
				select: {
					id: true,
					kind: true,
					title: true,
					description: true,
					url: true,
					fileName: true,
					fileType: true,
					fileSize: true,
				},
			},
		},
	});
	if (!w) return null;
	const row = toRow(w, today);
	if (row.status !== "showing" && !can(user, "kids.manage")) return null;
	return {
		...row,
		memoryVerse: w.memoryVerse,
		verseRef: w.verseRef,
		body: w.body,
		items: w.items.map((i) => ({
			...i,
			kind: i.kind === "file" ? "file" : "link",
		})),
	};
}

/** A file's storage key, if this person may open it. */
export async function getKidsFileForDownload(
	user: AppUser,
	itemId: string,
): Promise<{ key: string; fileName: string } | null> {
	if (!can(user, "kids.read")) return null;
	const item = await db.kidsWeekItem.findFirst({
		where: { id: itemId, kind: "file", week: { deletedAt: null } },
		select: {
			fileKey: true,
			fileName: true,
			week: { select: { ready: true, weekOf: true } },
		},
	});
	if (!item?.fileKey) return null;
	const today = await churchToday();
	const status = weekStatus(item.week.ready, ymdOf(item.week.weekOf), today);
	if (status !== "showing" && !can(user, "kids.manage")) return null;
	return { key: item.fileKey, fileName: item.fileName ?? "file" };
}
