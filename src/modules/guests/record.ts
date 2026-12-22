// A guest's own Visitor record (docs/07 § 55). Public — no account, so no
// permission check; guarded instead by validation, a hidden trap field in
// the forms, and limits on how many new records can be made.

import "server-only";
import { ConflictError } from "@/lib/auth/errors";
import { db } from "@/lib/db";
import { fireLater } from "@/modules/workflows/triggers";
import {
	canReuseGuestRecord,
	GUEST_LIMIT_MESSAGE,
	overGuestLimit,
} from "./rules";
import { type GuestInput, guestSchema } from "./schema";

const HOUR = 3600 * 1000;

/** Parse what the guest typed (throws ZodError with friendly messages). */
export function parseGuest(input: unknown): GuestInput {
	return guestSchema.parse(input);
}

/** The guest's record id: one they made before, or a new Visitor record. */
export async function guestPersonId(
	g: GuestInput,
	now = new Date(),
): Promise<string> {
	const earlier = await db.person.findMany({
		where: {
			createdVia: "guest",
			userId: null,
			deletedAt: null,
			email: { equals: g.email, mode: "insensitive" },
		},
		select: {
			id: true,
			createdVia: true,
			userId: true,
			email: true,
			firstName: true,
			lastName: true,
		},
		orderBy: { createdAt: "asc" },
	});
	const reuse = earlier.find((r) => canReuseGuestRecord(r, g));
	if (reuse) return reuse.id;

	const [byEmailToday, lastHour] = await Promise.all([
		db.person.count({
			where: {
				createdVia: "guest",
				email: { equals: g.email, mode: "insensitive" },
				createdAt: { gte: new Date(now.getTime() - 24 * HOUR) },
			},
		}),
		db.person.count({
			where: {
				createdVia: "guest",
				createdAt: { gte: new Date(now.getTime() - HOUR) },
			},
		}),
	]);
	if (overGuestLimit(byEmailToday, lastHour)) {
		throw new ConflictError(GUEST_LIMIT_MESSAGE);
	}
	const campus =
		(await db.campus.findFirst({
			where: { isDefault: true },
			select: { id: true },
		})) ??
		(await db.campus.findFirstOrThrow({
			where: { isActive: true },
			select: { id: true },
		}));
	const visitor = await db.membershipStatus.findFirst({
		where: { name: "Visitor", isActive: true },
		select: { id: true },
	});
	const p = await db.person.create({
		data: {
			campusId: campus.id,
			firstName: g.firstName,
			lastName: g.lastName,
			email: g.email,
			phone: g.phone ?? null,
			membershipStatusId: visitor?.id ?? null,
			createdVia: "guest",
		},
		select: { id: true },
	});
	// "Someone new signs up" automations (docs/07 § 124).
	fireLater({ kind: "new_profile", personIds: [p.id] });
	return p.id;
}
