// Registrations part 3 (docs/07 § 58).
// - registration.manage: assignment types and places, forms (waivers),
//   reminders, automations (the tag also needs tags.apply).
// - registration.edit: put people in places, check people in, email
//   everyone, download the roster (children hidden without
//   people.read_minors; money columns only with registration.payments).

"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { emailEnabled, sendEmail } from "@/lib/email/send";
import { getChurchPlace } from "@/modules/calendar/queries";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { toCsv } from "@/modules/people-export/csv";
import { contactEmails } from "./automations";
import { MESSAGES_PER_HOUR, parseAlertEmails, spotsLeft } from "./extras-rules";
import {
	agreementSchema,
	assignmentOptionSchema,
	assignmentTypeSchema,
	assignSchema,
	automationsSchema,
	checkInSchema,
	emailEveryoneSchema,
	exportSchema,
	idOnlySchema,
	reminderSchema,
	updateAgreementSchema,
	updateAssignmentOptionSchema,
	updateAssignmentTypeSchema,
	updateReminderSchema,
} from "./extras-schema";
import { failure, ok, type RegFormState, str } from "./form-helpers";
import { ledgerOf, ledgerSelect } from "./money-queries";
import { answerText, formatCost } from "./rules";

async function loadRegistration(id: string) {
	const r = await db.registration.findFirst({
		where: { id, deletedAt: null },
		select: { id: true, confirmTagId: true },
	});
	if (!r) throw new NotFoundError("Registration", id);
	return r;
}

async function loadType(id: string) {
	const t = await db.registrationAssignmentType.findFirst({
		where: { id, registration: { deletedAt: null } },
		select: { id: true, name: true, registrationId: true },
	});
	if (!t) throw new NotFoundError("AssignmentType", id);
	return t;
}

async function loadOption(id: string) {
	const o = await db.registrationAssignmentOption.findFirst({
		where: { id, type: { registration: { deletedAt: null } } },
		select: {
			id: true,
			name: true,
			typeId: true,
			type: { select: { registrationId: true } },
		},
	});
	if (!o) throw new NotFoundError("AssignmentOption", id);
	return o;
}

const changed = (
	user: AppUser,
	action: string,
	registrationId: string,
	metadata: Prisma.InputJsonObject,
) =>
	audit({
		actorUserId: user.id,
		action,
		entityType: "Registration",
		entityId: registrationId,
		metadata,
	});

// ─── Assignment set-up (manage) ────────────────────────────────────────────

export async function _addAssignmentType(user: AppUser, input: unknown) {
	const f = assignmentTypeSchema.parse(input);
	requirePermission(user, "registration.manage");
	await loadRegistration(f.registrationId);
	const n = await db.registrationAssignmentType.count({
		where: { registrationId: f.registrationId },
	});
	if (n >= 10) throw new ConflictError("Up to 10 kinds of assignment.");
	const t = await db.registrationAssignmentType.create({
		data: { ...f, sortOrder: n + 1 },
		select: { id: true },
	});
	await changed(user, "registration.assignment_type_added", f.registrationId, {
		name: f.name,
	});
	return t;
}

export async function _updateAssignmentType(user: AppUser, input: unknown) {
	const f = updateAssignmentTypeSchema.parse(input);
	requirePermission(user, "registration.manage");
	await loadType(f.id);
	await db.registrationAssignmentType.update({
		where: { id: f.id },
		data: { name: f.name, visibleToAttendees: f.visibleToAttendees },
	});
}

export async function _removeAssignmentType(user: AppUser, input: unknown) {
	const { id } = idOnlySchema.parse(input);
	requirePermission(user, "registration.manage");
	const t = await loadType(id);
	await db.registrationAssignmentType.delete({ where: { id } });
	await changed(
		user,
		"registration.assignment_type_removed",
		t.registrationId,
		{
			name: t.name,
		},
	);
}

export async function _addAssignmentOption(user: AppUser, input: unknown) {
	const f = assignmentOptionSchema.parse(input);
	requirePermission(user, "registration.manage");
	await loadType(f.typeId);
	const n = await db.registrationAssignmentOption.count({
		where: { typeId: f.typeId },
	});
	if (n >= 100) throw new ConflictError("Up to 100 places per kind.");
	return db.registrationAssignmentOption.create({
		data: {
			typeId: f.typeId,
			name: f.name,
			capacity: f.capacity ?? null,
			sortOrder: n + 1,
		},
		select: { id: true },
	});
}

export async function _updateAssignmentOption(user: AppUser, input: unknown) {
	const f = updateAssignmentOptionSchema.parse(input);
	requirePermission(user, "registration.manage");
	await loadOption(f.id);
	await db.registrationAssignmentOption.update({
		where: { id: f.id },
		data: { name: f.name, capacity: f.capacity ?? null },
	});
}

export async function _removeAssignmentOption(user: AppUser, input: unknown) {
	const { id } = idOnlySchema.parse(input);
	requirePermission(user, "registration.manage");
	const o = await loadOption(id);
	await db.registrationAssignmentOption.delete({ where: { id } });
	await changed(
		user,
		"registration.assignment_option_removed",
		o.type.registrationId,
		{ name: o.name },
	);
}

// ─── Putting people in places (edit) ───────────────────────────────────────

/** Put people in one place (or take them out). Limits are checked. */
export async function _assign(
	user: AppUser,
	input: unknown,
): Promise<{ count: number }> {
	const f = assignSchema.parse(input);
	requirePermission(user, "registration.edit");
	const t = await loadType(f.typeId);
	const ids = [...new Set(f.registrantIds)];
	const people = await db.registrant.findMany({
		where: { id: { in: ids }, registrationId: t.registrationId },
		select: { id: true },
	});
	if (people.length !== ids.length) {
		throw new NotFoundError("Registrant", ids.join(","));
	}
	if (!f.optionId) {
		const r = await db.registrantAssignment.deleteMany({
			where: { typeId: t.id, registrantId: { in: ids } },
		});
		return { count: r.count };
	}
	const o = await loadOption(f.optionId);
	if (o.typeId !== t.id) throw new NotFoundError("AssignmentOption", o.id);
	return db.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM registration_assignment_options WHERE id = ${o.id} FOR UPDATE`;
		const opt = await tx.registrationAssignmentOption.findUniqueOrThrow({
			where: { id: o.id },
			select: { name: true, capacity: true },
		});
		const already = await tx.registrantAssignment.count({
			where: {
				optionId: o.id,
				registrantId: { notIn: ids },
				registrant: { status: { in: ["confirmed", "waitlisted"] } },
			},
		});
		const left = spotsLeft(opt.capacity, already);
		if (left !== null && ids.length > left) {
			throw new ConflictError(
				left === 0
					? `${opt.name} is full.`
					: `${opt.name} has only ${left} spot${left === 1 ? "" : "s"} left.`,
			);
		}
		await tx.registrantAssignment.deleteMany({
			where: { typeId: t.id, registrantId: { in: ids } },
		});
		await tx.registrantAssignment.createMany({
			data: ids.map((registrantId) => ({
				registrantId,
				typeId: t.id,
				optionId: o.id,
			})),
		});
		return { count: ids.length };
	});
}

// ─── Check-in (edit) ───────────────────────────────────────────────────────

export async function _checkIn(user: AppUser, input: unknown) {
	const f = checkInSchema.parse(input);
	requirePermission(user, "registration.edit");
	const x = await db.registrant.findFirst({
		where: { id: f.id, registration: { deletedAt: null } },
		select: {
			id: true,
			status: true,
			submission: { select: { awaitingApprovalSince: true } },
		},
	});
	if (!x) throw new NotFoundError("Registrant", f.id);
	if (f.checkedIn && x.status !== "confirmed") {
		throw new ConflictError("Only confirmed people can be checked in.");
	}
	if (f.checkedIn && x.submission?.awaitingApprovalSince) {
		throw new ConflictError("This registration is still waiting for approval.");
	}
	await db.registrant.update({
		where: { id: x.id },
		data: f.checkedIn
			? { checkedInAt: new Date(), checkedInByUserId: user.id }
			: { checkedInAt: null, checkedInByUserId: null },
	});
}

// ─── Forms / waivers (manage) ──────────────────────────────────────────────

export async function _addAgreement(user: AppUser, input: unknown) {
	const f = agreementSchema.parse(input);
	requirePermission(user, "registration.manage");
	await loadRegistration(f.registrationId);
	const n = await db.registrationAgreement.count({
		where: { registrationId: f.registrationId },
	});
	if (n >= 10) throw new ConflictError("Up to 10 forms.");
	const a = await db.registrationAgreement.create({
		data: { ...f, sortOrder: n + 1 },
		select: { id: true },
	});
	await changed(user, "registration.form_added", f.registrationId, {
		title: f.title,
	});
	return a;
}

async function loadAgreement(id: string) {
	const a = await db.registrationAgreement.findFirst({
		where: { id, registration: { deletedAt: null } },
		select: { id: true, title: true, registrationId: true },
	});
	if (!a) throw new NotFoundError("Agreement", id);
	return a;
}

/** Signed copies keep the words people agreed to; edits apply to new ones. */
export async function _updateAgreement(user: AppUser, input: unknown) {
	const f = updateAgreementSchema.parse(input);
	requirePermission(user, "registration.manage");
	const a = await loadAgreement(f.id);
	await db.registrationAgreement.update({
		where: { id: f.id },
		data: { title: f.title, body: f.body, isActive: f.isActive },
	});
	await changed(user, "registration.form_changed", a.registrationId, {
		title: f.title,
		isActive: f.isActive,
	});
}

export async function _removeAgreement(user: AppUser, input: unknown) {
	const { id } = idOnlySchema.parse(input);
	requirePermission(user, "registration.manage");
	const a = await loadAgreement(id);
	await db.registrationAgreement.delete({ where: { id } });
	await changed(user, "registration.form_removed", a.registrationId, {
		title: a.title,
	});
}

// ─── Reminders (manage) ────────────────────────────────────────────────────

export async function _addReminder(user: AppUser, input: unknown) {
	const f = reminderSchema.parse(input);
	requirePermission(user, "registration.manage");
	await loadRegistration(f.registrationId);
	const n = await db.registrationReminder.count({
		where: { registrationId: f.registrationId },
	});
	if (n >= 5) throw new ConflictError("Up to 5 reminders.");
	return db.registrationReminder.create({
		data: {
			registrationId: f.registrationId,
			daysBefore: f.daysBefore,
			message: f.message ?? null,
		},
		select: { id: true },
	});
}

async function loadReminder(id: string) {
	const r = await db.registrationReminder.findFirst({
		where: { id, registration: { deletedAt: null } },
		select: { id: true, registrationId: true, sentAt: true },
	});
	if (!r) throw new NotFoundError("Reminder", id);
	return r;
}

export async function _updateReminder(user: AppUser, input: unknown) {
	const f = updateReminderSchema.parse(input);
	requirePermission(user, "registration.manage");
	const r = await loadReminder(f.id);
	if (r.sentAt) throw new ConflictError("That reminder was already sent.");
	await db.registrationReminder.update({
		where: { id: f.id },
		data: { daysBefore: f.daysBefore, message: f.message ?? null },
	});
}

export async function _removeReminder(user: AppUser, input: unknown) {
	const { id } = idOnlySchema.parse(input);
	requirePermission(user, "registration.manage");
	await loadReminder(id);
	await db.registrationReminder.delete({ where: { id } });
}

// ─── Automations (manage) ──────────────────────────────────────────────────

/**
 * Tag on confirm + staff alert addresses. A new tag is given to everyone
 * already confirmed; the old one comes off the people this registration
 * gave it to.
 */
export async function _saveAutomations(
	user: AppUser,
	input: unknown,
): Promise<{ added: number; removed: number }> {
	const f = automationsSchema.parse(input);
	requirePermission(user, "registration.manage");
	const r = await loadRegistration(f.id);
	const emails = parseAlertEmails(f.alertEmails);
	if (!emails.ok) {
		throw new ValidationError(emails.error, [
			{ path: ["alertEmails"], message: emails.error },
		]);
	}
	const next = f.confirmTagId || null;
	const tagChanges = next !== r.confirmTagId;
	if (tagChanges) {
		requirePermission(user, "tags.apply");
		if (next) {
			const tag = await db.tag.findFirst({
				where: { id: next, isActive: true },
				select: { id: true },
			});
			if (!tag) {
				throw new ValidationError("Pick a tag from the list.", [
					{ path: ["confirmTagId"], message: "Pick a tag from the list." },
				]);
			}
		}
	}
	const out = await db.$transaction(async (tx) => {
		await tx.registration.update({
			where: { id: r.id },
			data: {
				confirmTagId: next,
				alertEmails: emails.emails.join(", ") || null,
			},
		});
		if (!tagChanges) return { added: 0, removed: 0 };
		const removed = (
			await tx.personTag.deleteMany({
				where: { sourceRegistrationId: r.id },
			})
		).count;
		let added = 0;
		if (next) {
			const people = await tx.registrant.findMany({
				where: { registrationId: r.id, status: "confirmed" },
				select: { personId: true },
			});
			added = (
				await tx.personTag.createMany({
					data: people.map((p) => ({
						personId: p.personId,
						tagId: next,
						sourceRegistrationId: r.id,
						createdByUserId: user.id,
					})),
					skipDuplicates: true,
				})
			).count;
		}
		return { added, removed };
	});
	await changed(user, "registration.automations_changed", r.id, {
		confirmTagId: next,
		alertEmails: emails.emails.length,
		...out,
	});
	return out;
}

// ─── Email everyone (edit) ─────────────────────────────────────────────────

export async function _emailEveryone(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<{ count: number }> {
	const f = emailEveryoneSchema.parse(input);
	requirePermission(user, "registration.edit");
	await loadRegistration(f.registrationId);
	if (!emailEnabled()) {
		throw new ConflictError(
			"Email isn't set up yet — ask an admin to add the Resend key.",
		);
	}
	const recent = await db.registrationMessage.count({
		where: {
			registrationId: f.registrationId,
			createdAt: { gte: new Date(now.getTime() - 3600000) },
		},
	});
	if (recent >= MESSAGES_PER_HOUR) {
		throw new ConflictError(
			"That's a lot of emails for one hour — please wait a bit.",
		);
	}
	const to = await contactEmails(
		f.registrationId,
		f.audience === "everyone" ? ["confirmed", "waitlisted"] : [f.audience],
	);
	if (!to.length) {
		throw new ValidationError("No one to email yet.", [
			{ path: ["audience"], message: "No one to email yet." },
		]);
	}
	await db.registrationMessage.create({
		data: {
			registrationId: f.registrationId,
			audience: f.audience,
			subject: f.subject,
			body: f.body,
			recipientCount: to.length,
			sentByUserId: user.id,
		},
	});
	await changed(user, "registration.emailed", f.registrationId, {
		audience: f.audience,
		count: to.length,
	});
	const text = `${f.body}\n\n— Heart City Church`;
	after(async () => {
		for (const addr of to) {
			await sendEmail({ to: addr, subject: f.subject, text });
		}
	});
	return { count: to.length };
}

// ─── Download (edit) ───────────────────────────────────────────────────────

export type RosterExport = { csv: string; filename: string; count: number };

export async function _exportRoster(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<RosterExport> {
	const f = exportSchema.parse(input);
	requirePermission(user, "registration.edit");
	const seeMinors = can(user, "people.read_minors");
	const seeMoney = can(user, "registration.payments");
	const r = await db.registration.findFirst({
		where: { id: f.registrationId, deletedAt: null },
		select: {
			id: true,
			name: true,
			event: { select: { name: true } },
			questions: {
				where: { isActive: true },
				orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
				select: { id: true, label: true, scope: true },
			},
			assignmentTypes: {
				orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
				select: { id: true, name: true },
			},
		},
	});
	if (!r) throw new NotFoundError("Registration", f.registrationId);
	const { timezone } = await getChurchPlace();
	const rows = await db.registrant.findMany({
		where: {
			registrationId: r.id,
			...(f.includeCancelled ? {} : { status: { not: "cancelled" } }),
		},
		orderBy: [{ createdAt: "asc" }],
		select: {
			status: true,
			priceCents: true,
			checkedInAt: true,
			createdAt: true,
			person: {
				select: {
					firstName: true,
					nickname: true,
					lastName: true,
					birthdate: true,
				},
			},
			selectionType: { select: { name: true } },
			addOns: { select: { addOn: { select: { name: true } } } },
			assignments: {
				select: { typeId: true, option: { select: { name: true } } },
			},
			answers: {
				select: {
					questionId: true,
					value: true,
					question: { select: { kind: true } },
				},
			},
			submission: {
				select: {
					id: true,
					number: true,
					contactPerson: {
						select: {
							firstName: true,
							nickname: true,
							lastName: true,
							email: true,
							birthdate: true,
						},
					},
					answers: {
						select: {
							questionId: true,
							value: true,
							question: { select: { kind: true } },
						},
					},
					signatures: { select: { signedName: true } },
				},
			},
		},
	});
	const money = new Map<string, ReturnType<typeof ledgerOf>>();
	if (seeMoney) {
		const subs = await db.registrationSubmission.findMany({
			where: { registrationId: r.id },
			select: ledgerSelect,
		});
		for (const s of subs) money.set(s.id, ledgerOf(s));
	}
	const attendeeQs = r.questions.filter((q) => q.scope === "attendee");
	const regQs = r.questions.filter((q) => q.scope === "registration");
	const head = [
		"Registration #",
		"Submitted",
		"First name",
		"Last name",
		"Status",
		"Selection",
		"Price",
		"Add-ons",
		...r.assignmentTypes.map((t) => t.name),
		"Checked in",
		...attendeeQs.map((q) => q.label),
		...regQs.map((q) => q.label),
		"Contact",
		"Contact email",
		"Forms signed by",
		...(seeMoney ? ["Registration total", "Paid", "Balance"] : []),
	];
	const dollars = (c: number) => (c / 100).toFixed(2);
	const body = rows.map((x) => {
		const hidden = isProtectedMinor(x.person.birthdate, now) && !seeMinors;
		const c = x.submission?.contactPerson;
		const contactHidden = c
			? isProtectedMinor(c.birthdate, now) && !seeMinors
			: false;
		const ans = new Map(
			x.answers.map((a) => [
				a.questionId,
				answerText(a.question.kind, a.value),
			]),
		);
		const sAns = new Map(
			(x.submission?.answers ?? []).map((a) => [
				a.questionId,
				answerText(a.question.kind, a.value),
			]),
		);
		const where = new Map(x.assignments.map((a) => [a.typeId, a.option.name]));
		const l = x.submission ? money.get(x.submission.id) : undefined;
		return [
			x.submission ? String(x.submission.number) : "",
			formatInCampusTz(x.createdAt, timezone, "datetime"),
			hidden ? "Child" : x.person.nickname || x.person.firstName,
			hidden ? "(hidden)" : x.person.lastName,
			x.status,
			x.selectionType?.name ?? "Standard",
			x.priceCents ? formatCost(x.priceCents) : "",
			hidden ? "" : x.addOns.map((a) => a.addOn.name).join("; "),
			...r.assignmentTypes.map((t) => (hidden ? "" : (where.get(t.id) ?? ""))),
			x.checkedInAt ? formatInCampusTz(x.checkedInAt, timezone, "time") : "",
			...attendeeQs.map((q) => (hidden ? "" : (ans.get(q.id) ?? ""))),
			...regQs.map((q) => (contactHidden ? "" : (sAns.get(q.id) ?? ""))),
			c && !contactHidden ? `${c.nickname || c.firstName} ${c.lastName}` : "",
			c && !contactHidden ? (c.email ?? "") : "",
			contactHidden
				? ""
				: [
						...new Set(
							(x.submission?.signatures ?? []).map((s) => s.signedName),
						),
					].join("; "),
			...(seeMoney
				? l
					? [
							dollars(l.totalCents),
							dollars(l.paidCents),
							dollars(l.balanceCents),
						]
					: ["", "", ""]
				: []),
		];
	});
	await changed(user, "registration.exported", r.id, {
		count: body.length,
		includeCancelled: f.includeCancelled,
		children: seeMinors,
		money: seeMoney,
	});
	const slug =
		(r.name?.trim() || r.event?.name || "registration")
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, "")
			.slice(0, 40) || "registration";
	return {
		csv: toCsv([head, ...body]),
		filename: `${slug}-${now.toISOString().slice(0, 10)}.csv`,
		count: body.length,
	};
}

// ─── Form actions ──────────────────────────────────────────────────────────

function revalidate(registrationId: string) {
	revalidatePath(`/registrations/${registrationId}`, "layout");
}

async function run(
	prev: RegFormState,
	formData: FormData,
	fn: (user: AppUser) => Promise<unknown>,
): Promise<RegFormState> {
	const user = await getCurrentUser();
	try {
		await fn(user);
	} catch (err) {
		return failure(err, prev);
	}
	revalidate(str(formData, "registrationId"));
	return ok(prev);
}

export async function addAssignmentTypeFormAction(
	prev: RegFormState,
	formData: FormData,
) {
	return run(prev, formData, (u) =>
		_addAssignmentType(u, {
			registrationId: str(formData, "registrationId"),
			name: str(formData, "name"),
			visibleToAttendees: formData.get("visibleToAttendees") === "on",
		}),
	);
}

export async function updateAssignmentTypeFormAction(
	prev: RegFormState,
	formData: FormData,
) {
	return run(prev, formData, (u) =>
		_updateAssignmentType(u, {
			id: str(formData, "id"),
			name: str(formData, "name"),
			visibleToAttendees: formData.get("visibleToAttendees") === "on",
		}),
	);
}

export async function removeAssignmentTypeFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _removeAssignmentType(user, { id: str(formData, "id") });
	revalidate(str(formData, "registrationId"));
}

export async function addAssignmentOptionFormAction(
	prev: RegFormState,
	formData: FormData,
) {
	return run(prev, formData, (u) =>
		_addAssignmentOption(u, {
			typeId: str(formData, "typeId"),
			name: str(formData, "name"),
			capacity: str(formData, "capacity"),
		}),
	);
}

export async function updateAssignmentOptionFormAction(
	prev: RegFormState,
	formData: FormData,
) {
	return run(prev, formData, (u) =>
		_updateAssignmentOption(u, {
			id: str(formData, "id"),
			name: str(formData, "name"),
			capacity: str(formData, "capacity"),
		}),
	);
}

export async function removeAssignmentOptionFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _removeAssignmentOption(user, { id: str(formData, "id") });
	revalidate(str(formData, "registrationId"));
}

/** Ticked people (`pick` checkboxes) into one place. */
export async function assignFormAction(prev: RegFormState, formData: FormData) {
	return run(prev, formData, (u) =>
		_assign(u, {
			registrantIds: formData
				.getAll("pick")
				.filter((v): v is string => typeof v === "string"),
			typeId: str(formData, "typeId"),
			optionId: str(formData, "optionId"),
		}),
	);
}

/** One person's place from a row's dropdown. */
export async function assignOneFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _assign(user, {
		registrantIds: [str(formData, "registrantId")],
		typeId: str(formData, "typeId"),
		optionId: str(formData, "optionId"),
	});
	revalidate(str(formData, "registrationId"));
}

export async function checkInFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _checkIn(user, {
		id: str(formData, "id"),
		checkedIn: str(formData, "checkedIn") === "true",
	});
	revalidate(str(formData, "registrationId"));
}

export async function addAgreementFormAction(
	prev: RegFormState,
	formData: FormData,
) {
	return run(prev, formData, (u) =>
		_addAgreement(u, {
			registrationId: str(formData, "registrationId"),
			title: str(formData, "title"),
			body: str(formData, "body"),
		}),
	);
}

export async function updateAgreementFormAction(
	prev: RegFormState,
	formData: FormData,
) {
	return run(prev, formData, (u) =>
		_updateAgreement(u, {
			id: str(formData, "id"),
			title: str(formData, "title"),
			body: str(formData, "body"),
			isActive: formData.get("isActive") === "on",
		}),
	);
}

export async function removeAgreementFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _removeAgreement(user, { id: str(formData, "id") });
	revalidate(str(formData, "registrationId"));
}

export async function addReminderFormAction(
	prev: RegFormState,
	formData: FormData,
) {
	return run(prev, formData, (u) =>
		_addReminder(u, {
			registrationId: str(formData, "registrationId"),
			daysBefore: str(formData, "daysBefore"),
			message: str(formData, "message"),
		}),
	);
}

export async function updateReminderFormAction(
	prev: RegFormState,
	formData: FormData,
) {
	return run(prev, formData, (u) =>
		_updateReminder(u, {
			id: str(formData, "id"),
			daysBefore: str(formData, "daysBefore"),
			message: str(formData, "message"),
		}),
	);
}

export async function removeReminderFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _removeReminder(user, { id: str(formData, "id") });
	revalidate(str(formData, "registrationId"));
}

export async function saveAutomationsFormAction(
	prev: RegFormState,
	formData: FormData,
) {
	return run(prev, formData, (u) =>
		_saveAutomations(u, {
			id: str(formData, "registrationId"),
			confirmTagId: str(formData, "confirmTagId"),
			alertEmails: str(formData, "alertEmails"),
		}),
	);
}

export type EmailEveryoneState = RegFormState & { sent?: number };

export async function emailEveryoneFormAction(
	prev: EmailEveryoneState,
	formData: FormData,
): Promise<EmailEveryoneState> {
	const user = await getCurrentUser();
	try {
		const { count } = await _emailEveryone(user, {
			registrationId: str(formData, "registrationId"),
			audience: str(formData, "audience"),
			subject: str(formData, "subject"),
			body: str(formData, "body"),
		});
		revalidate(str(formData, "registrationId"));
		return { ...ok(prev), sent: count };
	} catch (err) {
		return failure(err, prev);
	}
}

export async function exportRosterAction(input: {
	registrationId: string;
	includeCancelled: boolean;
}): Promise<{ ok: true; data: RosterExport } | { ok: false; error: string }> {
	const user = await getCurrentUser();
	try {
		return { ok: true, data: await _exportRoster(user, input) };
	} catch (err) {
		const e = failure(err, { attempt: 0 });
		return { ok: false, error: e.error ?? "Couldn't make the file." };
	}
}
