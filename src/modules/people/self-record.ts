// A first-time guest makes their own Visitor record (docs/07 § 45): when
// someone signs in but the church has no record for them yet, they type
// their name (and phone, if they like) and get a Visitor record linked to
// their account. Staff can merge it later if it turns out to be a duplicate.

import "server-only";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { ConflictError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

export const myRecordSchema = z.object({
	firstName: z.string().trim().min(1, "Enter your first name.").max(80),
	lastName: z.string().trim().min(1, "Enter your last name.").max(80),
	phone: z.preprocess(
		(v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
		z
			.string()
			.trim()
			.max(30)
			.regex(/^[\d\s()+.-]{7,}$/, "That phone number doesn't look right.")
			.optional(),
	),
});

/** Returns the new record's id. Only for accounts with no record yet. */
export async function _createMyRecord(
	user: AppUser,
	input: unknown,
	via: string,
): Promise<string> {
	const f = myRecordSchema.parse(input);
	requirePermission(user, "people.create_self");
	const linked = await db.person.findFirst({
		where: { userId: user.id },
		select: { id: true },
	});
	if (linked) throw new ConflictError("Your account already has a record.");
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
	return db.$transaction(async (tx) => {
		const p = await tx.person.create({
			data: {
				userId: user.id,
				campusId: campus.id,
				firstName: f.firstName,
				lastName: f.lastName,
				email: user.email || null,
				phone: f.phone ?? null,
				membershipStatusId: visitor?.id ?? null,
			},
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "person.self_created",
				entityType: "Person",
				entityId: p.id,
				metadata: { via },
			},
			tx,
		);
		return p.id;
	});
}
