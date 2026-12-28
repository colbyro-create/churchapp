// Delete my account (docs/07 § 140). See rules.ts for what goes and stays.

import "server-only";
import { Prisma } from "@prisma/client";
import { audit } from "@/lib/audit/log";
import { ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { confirmWordOk, deletedEmail, FORMER_NAME } from "./rules";

export type DeleteAccountInput = {
	confirm: string;
	/** Also soft-delete their church record (Person). */
	removeRecord: boolean;
};

export type DeleteAccountResult = {
	/** Supabase Auth user to remove after the DB work (null = none). */
	authUserId: string | null;
	recordRemoved: boolean;
};

/** Wipes the account in one transaction. Removing the sign-in is separate. */
export async function _deleteMyAccount(
	user: AppUser,
	input: DeleteAccountInput,
	now: Date = new Date(),
): Promise<DeleteAccountResult> {
	requirePermission(user, "account.delete");
	if (!confirmWordOk(input.confirm)) {
		throw new ValidationError("Type DELETE to confirm.");
	}
	return db.$transaction(async (tx) => {
		const row = await tx.user.findFirst({
			where: { id: user.id, deletedAt: null },
			select: { id: true, authUserId: true, person: { select: { id: true } } },
		});
		if (!row) throw new ValidationError("This account is already deleted.");
		const userId = row.id;
		const personId = row.person?.id ?? null;

		// Only theirs: gone.
		await tx.pushSubscription.deleteMany({ where: { userId } });
		await tx.groupChatMute.deleteMany({ where: { userId } });
		await tx.sermonProgress.deleteMany({ where: { userId } });
		await tx.appVisitDay.deleteMany({ where: { userId } });
		await tx.assistantEmailDraft.deleteMany({ where: { userId } });
		await tx.familySearch.deleteMany({ where: { userId } });
		await tx.prayerRequest.deleteMany({ where: { userId } });
		await tx.moduleGrant.deleteMany({ where: { userId } });

		// Church record: unlinked, kept unless they asked to remove it.
		let recordRemoved = false;
		if (personId) {
			await tx.person.update({
				where: { id: personId },
				data: input.removeRecord
					? { userId: null, deletedAt: now }
					: { userId: null },
			});
			recordRemoved = input.removeRecord;
		}

		await tx.user.update({
			where: { id: userId },
			data: {
				authUserId: null,
				clerkId: null,
				email: deletedEmail(userId),
				firstName: FORMER_NAME.firstName,
				lastName: FORMER_NAME.lastName,
				role: "member",
				servicesAccess: "auto",
				deletedAt: now,
			},
		});
		await audit(
			{
				actorUserId: userId,
				action: "account.deleted",
				entityType: "User",
				entityId: userId,
				metadata: { recordRemoved, personId },
			},
			tx,
		);
		return { authUserId: row.authUserId, recordRemoved };
	});
}

/**
 * Removes the Supabase Auth sign-in (and with it their sessions and
 * two-step factors). The app's database login can delete from auth.users
 * on Supabase; locally and in tests there's no auth schema, so it's
 * skipped. Never throws: the account is already wiped, so a failure is
 * only logged and audited for the office to finish by hand.
 */
export async function removeSignIn(
	userId: string,
	authUserId: string | null,
): Promise<boolean> {
	if (!authUserId) return true;
	try {
		const [{ present }] = await db.$queryRaw<{ present: boolean }[]>(
			Prisma.sql`SELECT to_regclass('auth.users') IS NOT NULL AS present`,
		);
		if (!present) return true;
		await db.$executeRaw(
			Prisma.sql`DELETE FROM auth.users WHERE id = ${authUserId}::uuid`,
		);
		return true;
	} catch (err) {
		console.error("[account] could not remove the sign-in", err);
		await audit({
			actorUserId: userId,
			action: "account.signin_remove_failed",
			entityType: "User",
			entityId: userId,
		}).catch(() => undefined);
		return false;
	}
}
