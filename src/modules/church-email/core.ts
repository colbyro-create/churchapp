// Church email changes (docs/07 § 67). Internal `_verbNoun(user, input)`
// functions; the "use server" wrappers live in actions.ts.
import "server-only";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { emailEnabled, sendEmail } from "@/lib/email/send";
import { later } from "@/modules/groups/automations";
import { getListAudience, personForToken } from "./queries";
import {
	cleanEmail,
	emailFooter,
	fillEmail,
	LIST_EMAILS_PER_HOUR,
	MAX_RECIPIENTS,
	skippedText,
} from "./rules";
import {
	emailSettingSchema,
	saveGreetingSchema,
	sendListEmailSchema,
	testEmailSchema,
} from "./schema";
import { deliverListEmail } from "./send";

const notSetUp = () =>
	new ConflictError(
		"Email isn't set up yet — ask an admin to add the Resend key in Vercel.",
	);

export async function _saveGreeting(user: AppUser, input: unknown) {
	const f = saveGreetingSchema.parse(input);
	requirePermission(user, "email.greetings");
	await db.$transaction(async (tx) => {
		await tx.greeting.upsert({
			where: { kind: f.kind },
			create: f,
			update: { enabled: f.enabled, subject: f.subject, body: f.body },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "email.greeting_changed",
				entityType: "Greeting",
				entityId: f.kind,
				metadata: { enabled: f.enabled },
			},
			tx,
		);
	});
	return { kind: f.kind };
}

/** Send what's typed to the person sending it, so they can check it. */
export async function _sendTestEmail(user: AppUser, input: unknown) {
	const f = testEmailSchema.parse(input);
	if (!can(user, "email.send") && !can(user, "email.greetings")) {
		requirePermission(user, "email.send");
	}
	if (!emailEnabled()) throw notSetUp();
	const to = cleanEmail(user.email);
	if (!to) throw new ValidationError("Your account has no email.", []);
	const v = {
		firstName: user.firstName || "Friend",
		years: f.kind === "anniversary" ? 10 : null,
	};
	const ok = await sendEmail({
		to,
		subject: `[Test] ${fillEmail(f.subject, v)}`,
		text:
			fillEmail(f.body, v) +
			emailFooter("(the real email has a link here to stop these emails)"),
	});
	if (!ok) throw new ConflictError("The test didn't send — try again soon.");
	return { to };
}

export async function _sendListEmail(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<{ id: string; count: number }> {
	const f = sendListEmailSchema.parse(input);
	requirePermission(user, "email.send");
	if (!emailEnabled()) throw notSetUp();
	const recent = await db.listEmail.count({
		where: {
			sentByUserId: user.id,
			createdAt: { gte: new Date(now.getTime() - 3_600_000) },
		},
	});
	if (recent >= LIST_EMAILS_PER_HOUR) {
		throw new ConflictError(
			"That's a lot of emails for one hour — please wait a bit.",
		);
	}
	const audience = await getListAudience(user, f.listId, now);
	if (audience.tooMany) {
		throw new ConflictError(
			`That list has more than ${MAX_RECIPIENTS} email addresses — split it into smaller lists.`,
		);
	}
	if (!audience.recipients.length) {
		throw new ValidationError(
			`No one on this list can get this email. ${skippedText(audience)}`.trim(),
			[],
		);
	}
	const id = await db.$transaction(async (tx) => {
		const e = await tx.listEmail.create({
			data: {
				listId: audience.listId,
				listName: audience.listName,
				subject: f.subject,
				body: f.body,
				sentByUserId: user.id,
				recipientCount: audience.recipients.length,
				skippedChildren: audience.skippedChildren,
				skippedNoEmail: audience.skippedNoEmail,
				skippedOptOut: audience.skippedOptOut,
			},
			select: { id: true },
		});
		await tx.listEmailRecipient.createMany({
			data: audience.recipients.map((r) => ({
				listEmailId: e.id,
				personId: r.personIds[0] ?? null,
				email: r.email,
				names: r.names,
			})),
		});
		await audit(
			{
				actorUserId: user.id,
				action: "email.list_sent",
				entityType: "ListEmail",
				entityId: e.id,
				metadata: {
					listId: audience.listId,
					recipients: audience.recipients.length,
				},
			},
			tx,
		);
		return e.id;
	});
	later((origin) => deliverListEmail(id, origin));
	return { id, count: audience.recipients.length };
}

/**
 * "Stop these emails" / "Start again" from the link in an email. No
 * sign-in: the long random token is the key. Covers everyone (not deleted)
 * who shares that email address.
 */
export async function _setEmailSetting(input: unknown, now = new Date()) {
	const f = emailSettingSchema.parse(input);
	const p = await personForToken(f.token);
	if (!p) throw new NotFoundError("Email link", "token");
	const email = cleanEmail(p.email);
	const where = email
		? {
				deletedAt: null,
				OR: [
					{ id: p.id },
					{ email: { equals: email, mode: "insensitive" as const } },
				],
			}
		: { id: p.id };
	await db.person.updateMany({
		where,
		data: { emailOptOutAt: f.stop ? now : null },
	});
	return { stopped: f.stop };
}
