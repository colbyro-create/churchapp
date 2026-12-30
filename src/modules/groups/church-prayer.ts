// The church-wide prayer group (docs/07 §§ 49, 159). Every adult can join it,
// read and add requests, and get an alert when someone posts. It must always
// exist: if it's missing (never made, or removed), it is made again —
// or brought back — the first time someone opens Prayer or Home.
import { db } from "@/lib/db";

export const CHURCH_PRAYER_ID = "church-prayer";

/** Make sure one church-wide prayer group exists. Safe to call often. */
export async function ensureChurchPrayerGroup(): Promise<void> {
	const live = await db.group.findFirst({
		where: { everyone: true, deletedAt: null },
		select: { id: true },
	});
	if (live) return;
	const old = await db.group.findUnique({
		where: { id: CHURCH_PRAYER_ID },
		select: { id: true },
	});
	if (old) {
		await db.group.update({
			where: { id: CHURCH_PRAYER_ID },
			data: { deletedAt: null, everyone: true },
		});
		return;
	}
	const [campus, owner] = await Promise.all([
		db.campus.findFirst({
			orderBy: { createdAt: "asc" },
			select: { id: true },
		}),
		db.user.findFirst({
			where: { role: "admin", deletedAt: null },
			orderBy: { createdAt: "asc" },
			select: { id: true },
		}),
	]);
	if (!campus || !owner) return;
	await db.group.upsert({
		where: { id: CHURCH_PRAYER_ID },
		update: {},
		create: {
			id: CHURCH_PRAYER_ID,
			campusId: campus.id,
			name: "Heart City Prayer",
			description:
				"Share what you need prayer for, and pray for each other. Join to see requests, add your own and get an alert when someone posts.",
			joinMode: "closed",
			isListed: false,
			visibility: "private",
			membersConfidential: true,
			showSchedule: false,
			everyone: true,
			createdByUserId: owner.id,
		},
	});
}
