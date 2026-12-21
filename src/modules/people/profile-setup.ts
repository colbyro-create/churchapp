// "Set up your profile" (docs/07 § 118): anyone signed in without a church
// record types their name (and phone, if they like), confirms they're 18 or
// older, and gets a Visitor record linked to their account. Their account
// name is filled in from it when blank, so sign-in can create records for
// them from then on. Children get added by a parent from My family instead.
//
// An imported record with the same email is linked automatically at sign-in
// (person-claim.ts). When several grown-ups share that email we still don't
// guess: a new record is made and staff merge it from People → Duplicates.

import "server-only";
import { z } from "zod";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { _createMyRecord, myRecordSchema } from "./self-record";

export const setUpProfileSchema = myRecordSchema.extend({
	adult: z.literal("on", {
		message:
			"This is for grown-ups. If you're 18 or under, ask a parent to add you from their family.",
	}),
});

/** Returns the new record's id. */
export async function _setUpMyProfile(
	user: AppUser,
	input: unknown,
): Promise<string> {
	const f = setUpProfileSchema.parse(input);
	requirePermission(user, "people.create_self");
	const personId = await _createMyRecord(user, f, "profile-setup");
	// Give the account a name too (blank on email-only sign-ups).
	await db.user.updateMany({
		where: { id: user.id, firstName: "" },
		data: { firstName: f.firstName },
	});
	await db.user.updateMany({
		where: { id: user.id, lastName: "" },
		data: { lastName: f.lastName },
	});
	return personId;
}
