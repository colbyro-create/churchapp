// Prayer request reads (docs/07 § 49).
//   • your own requests → prayer.submit
//   • the inbox         → prayer.read: staff + prayer partners (audited `prayer.viewed`, ≤ every 30 min)

import "server-only";
import { audit } from "@/lib/audit/log";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { displayName } from "./rules";

export type MyPrayerRow = {
	id: string;
	body: string;
	createdAt: Date;
	prayedAt: Date | null;
};

export async function listMyPrayerRequests(
	user: AppUser,
): Promise<MyPrayerRow[]> {
	requirePermission(user, "prayer.submit");
	return db.prayerRequest.findMany({
		where: { userId: user.id },
		orderBy: { createdAt: "desc" },
		take: 10,
		select: { id: true, body: true, createdAt: true, prayedAt: true },
	});
}

export type PrayerInboxRow = {
	id: string;
	body: string;
	wantsContact: boolean;
	createdAt: Date;
	prayedAt: Date | null;
	archivedAt: Date | null;
	name: string;
	personId: string | null;
	email: string;
	phone: string | null;
};

export type PrayerView = "new" | "prayed" | "archived";

const THIRTY_MIN = 30 * 60 * 1000;

export async function listPrayerRequests(
	user: AppUser,
	view: PrayerView,
	now = new Date(),
): Promise<PrayerInboxRow[]> {
	requirePermission(user, "prayer.read");
	const recentlyLogged =
		(await db.auditLog.count({
			where: {
				actorUserId: user.id,
				action: "prayer.viewed",
				createdAt: { gte: new Date(now.getTime() - THIRTY_MIN) },
			},
		})) > 0;
	if (!recentlyLogged) {
		await audit({
			actorUserId: user.id,
			action: "prayer.viewed",
			entityType: "PrayerRequest",
			entityId: "inbox",
			metadata: { view },
		});
	}
	const where =
		view === "archived"
			? { archivedAt: { not: null } }
			: view === "prayed"
				? { archivedAt: null, prayedAt: { not: null } }
				: { archivedAt: null, prayedAt: null };
	const rows = await db.prayerRequest.findMany({
		where,
		orderBy: { createdAt: "desc" },
		take: 100,
		select: {
			id: true,
			body: true,
			wantsContact: true,
			createdAt: true,
			prayedAt: true,
			archivedAt: true,
			personId: true,
			person: {
				select: {
					firstName: true,
					lastName: true,
					phone: true,
					email: true,
					deletedAt: true,
				},
			},
			user: { select: { firstName: true, lastName: true, email: true } },
		},
	});
	return rows.map((r) => {
		const person = r.person && !r.person.deletedAt ? r.person : null;
		return {
			id: r.id,
			body: r.body,
			wantsContact: r.wantsContact,
			createdAt: r.createdAt,
			prayedAt: r.prayedAt,
			archivedAt: r.archivedAt,
			name: displayName({ person, user: r.user }),
			personId: person ? r.personId : null,
			email: person?.email || r.user.email,
			phone: person?.phone ?? null,
		};
	});
}

/** New (not yet prayed for, not archived) — for the leader Home card. */
export async function countNewPrayerRequests(user: AppUser): Promise<number> {
	requirePermission(user, "prayer.read");
	return db.prayerRequest.count({
		where: { archivedAt: null, prayedAt: null },
	});
}
