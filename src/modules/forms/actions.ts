// Forms (docs/07 § 64).
//
// Permissions:
//   • build: _createForm, _copyForm, _saveFormSettings, _saveFormBasics,
//     _addField, _addPaletteField, _updateField, _saveField, _moveField,
//     _reorderFields, _removeField, _deleteForm → forms.manage (admin + staff)
//   • read: listSubmissionTable / submissionsCsv → forms.submissions
//   • review: _setSubmissionStatus, _deleteSubmission → forms.submissions
//   • send: _submitForm → anyone while the form is open (signed-in people
//     only when the form says so). No account needed, so it's guarded by a
//     hidden trap field, per-email and per-form limits, and full checks of
//     every answer. Signed-out senders get a Visitor record only when they
//     give their name + email and confirm they're 18 or older.

"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionResult, toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import { type AppUser, getCurrentUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { isSignedIn } from "@/lib/auth/signed-in";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { later } from "@/modules/groups/automations";
import { guestPersonId } from "@/modules/guests/record";
import { addTagToPeople } from "@/modules/tags/add";
import { addCard, applyEffects } from "@/modules/workflows/engine";
import { sendNewSubmissionAlert } from "./notify";
import { submissionsCsv } from "./queries";
import {
	CONTACT_FIELDS,
	checkAnswers,
	conditionChoices,
	DAILY_LIMIT_PER_EMAIL,
	type FieldDef,
	HOURLY_LIMIT_PER_FORM,
	hasChoices,
	isLocked,
	MAX_FIELDS,
	PALETTE,
	PERSON_FIELDS,
	parseOptions,
	personDetails,
	profileFill,
	readShowIf,
	readWorkflowMap,
	workflowsFor,
} from "./rules";
import {
	addFieldSchema,
	createFormSchema,
	formBasicsSchema,
	formSettingsSchema,
	idSchema,
	moveFieldSchema,
	paletteFieldSchema,
	reorderFieldsSchema,
	saveFieldSchema,
	submissionStatusSchema,
	submitSchema,
	updateFieldSchema,
} from "./schema";

const HOUR = 3600 * 1000;

async function liveForm(id: string) {
	const f = await db.form.findFirst({
		where: { id, deletedAt: null },
		select: { id: true },
	});
	if (!f) throw new NotFoundError("Form", id);
	return f;
}

// ─── Building ──────────────────────────────────────────────────────────────

export async function _createForm(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	requirePermission(user, "forms.manage");
	const { title } = createFormSchema.parse(input ?? {});
	// Blank start (docs/07 § 135): name + email, which every form asks.
	const form = await db.form.create({
		data: {
			title: title || "Untitled form",
			confirmationMessage: "Thank you! We got your answers.",
			createdByUserId: user.id,
			fields: {
				create: CONTACT_FIELDS.map((f, i) => ({
					label: f.label,
					type: f.type,
					required: true,
					mapsTo: f.mapsTo,
					position: i,
				})),
			},
		},
		select: { id: true },
	});
	await audit({
		actorUserId: user.id,
		action: "form.created",
		entityType: "Form",
		entityId: form.id,
		metadata: {},
	});
	return form;
}

export async function _saveFormSettings(user: AppUser, input: unknown) {
	requirePermission(user, "forms.manage");
	const { id, ...data } = formSettingsSchema.parse(input);
	await liveForm(id);
	if (data.tagId) {
		const tag = await db.tag.findFirst({
			where: { id: data.tagId, isActive: true },
			select: { id: true },
		});
		if (!tag) throw new ValidationError("Pick a tag from the list.");
	}
	if (data.workflowId) {
		const wf = await db.workflow.findFirst({
			where: { id: data.workflowId, deletedAt: null, steps: { some: {} } },
			select: { id: true },
		});
		if (!wf) throw new ValidationError("Pick a workflow from the list.");
	}
	await db.form.update({ where: { id }, data });
	return { id };
}

/** Clean up a question: choices for pick questions, a profile detail only on a matching type. */
function cleanField(v: {
	type: FieldDef["type"];
	optionsText: string;
	required: boolean;
	mapsTo: FieldDef["mapsTo"];
}) {
	const options = hasChoices(v.type) ? parseOptions(v.optionsText) : [];
	if (hasChoices(v.type) && options.length === 0) {
		throw new ValidationError("Add at least one choice, one per line.");
	}
	if (v.mapsTo) {
		const pf = PERSON_FIELDS.find((p) => p.value === v.mapsTo);
		if (!pf?.types.includes(v.type)) {
			throw new ValidationError(
				`"${pf?.label ?? v.mapsTo}" needs a ${pf?.types.join(" or ")} question.`,
			);
		}
	}
	return {
		options,
		required: v.type === "heading" ? false : v.required,
		mapsTo: v.mapsTo,
	};
}

async function noOtherMapping(
	formId: string,
	mapsTo: FieldDef["mapsTo"],
	exceptId?: string,
) {
	if (!mapsTo) return;
	const other = await db.formField.findFirst({
		where: { formId, mapsTo, ...(exceptId ? { id: { not: exceptId } } : {}) },
		select: { id: true },
	});
	if (other) {
		throw new ValidationError(
			"Another question already fills that profile detail.",
		);
	}
}

export async function _addField(user: AppUser, input: unknown) {
	requirePermission(user, "forms.manage");
	const v = addFieldSchema.parse(input);
	await liveForm(v.formId);
	const clean = cleanField(v);
	await noOtherMapping(v.formId, clean.mapsTo);
	const [count, last] = await Promise.all([
		db.formField.count({ where: { formId: v.formId } }),
		db.formField.findFirst({
			where: { formId: v.formId },
			orderBy: { position: "desc" },
			select: { position: true },
		}),
	]);
	if (count >= MAX_FIELDS)
		throw new ValidationError(`A form can have up to ${MAX_FIELDS} questions.`);
	return db.formField.create({
		data: {
			formId: v.formId,
			label: v.label,
			help: v.help,
			type: v.type,
			...clean,
			position: (last?.position ?? -1) + 1,
		},
		select: { id: true },
	});
}

export async function _updateField(user: AppUser, input: unknown) {
	requirePermission(user, "forms.manage");
	const v = updateFieldSchema.parse(input);
	const field = await db.formField.findUnique({
		where: { id: v.id },
		select: {
			id: true,
			formId: true,
			mapsTo: true,
			type: true,
			form: { select: { deletedAt: true } },
		},
	});
	if (!field || field.form.deletedAt)
		throw new NotFoundError("FormField", v.id);
	if (isLocked(field) && (v.mapsTo !== field.mapsTo || v.type !== field.type))
		throw new ValidationError("Name and email are always asked.");
	const clean = cleanField(v);
	await noOtherMapping(field.formId, clean.mapsTo, field.id);
	await db.formField.update({
		where: { id: v.id },
		data: { label: v.label, help: v.help, type: v.type, ...clean },
	});
	return { id: v.id, formId: field.formId };
}

export async function _moveField(user: AppUser, input: unknown) {
	requirePermission(user, "forms.manage");
	const v = moveFieldSchema.parse(input);
	const field = await db.formField.findUnique({
		where: { id: v.id },
		select: { id: true, formId: true, position: true },
	});
	if (!field) throw new NotFoundError("FormField", v.id);
	const neighbor = await db.formField.findFirst({
		where: {
			formId: field.formId,
			position:
				v.dir === "up" ? { lt: field.position } : { gt: field.position },
		},
		orderBy: { position: v.dir === "up" ? "desc" : "asc" },
		select: { id: true, position: true },
	});
	if (!neighbor) return { formId: field.formId };
	await db.$transaction([
		db.formField.update({
			where: { id: field.id },
			data: { position: neighbor.position },
		}),
		db.formField.update({
			where: { id: neighbor.id },
			data: { position: field.position },
		}),
	]);
	return { formId: field.formId };
}

export async function _removeField(user: AppUser, input: unknown) {
	requirePermission(user, "forms.manage");
	const { id } = idSchema.parse(input);
	const field = await db.formField.findUnique({
		where: { id },
		select: { formId: true, mapsTo: true },
	});
	if (!field) throw new NotFoundError("FormField", id);
	if (isLocked(field))
		throw new ValidationError(
			"Name and email are always asked, so they can't be removed.",
		);
	// Shown-if conditions pointing at it go too.
	await db.formField.updateMany({
		where: { formId: field.formId, showIf: { path: ["fieldId"], equals: id } },
		data: { showIf: Prisma.DbNull },
	});
	// Past answers keep the question's words, so removing is safe.
	await db.formField.delete({ where: { id } });
	return { formId: field.formId };
}

// ─── Builder (docs/07 § 135) ───────────────────────────────────────────────

async function editableField(id: string) {
	const field = await db.formField.findUnique({
		where: { id },
		select: {
			id: true,
			formId: true,
			type: true,
			mapsTo: true,
			position: true,
			workflowMap: true,
			form: { select: { deletedAt: true } },
		},
	});
	if (!field || field.form.deletedAt) throw new NotFoundError("FormField", id);
	return field;
}

/** Add a question from the "Add a field" list, at the end. */
export async function _addPaletteField(user: AppUser, input: unknown) {
	requirePermission(user, "forms.manage");
	const v = paletteFieldSchema.parse(input);
	await liveForm(v.formId);
	const item = PALETTE.find((p) => p.key === v.key);
	if (!item) throw new ValidationError("Pick a question type.");
	const make = item.make;
	if (make.mapsTo) {
		const other = await db.formField.findFirst({
			where: { formId: v.formId, mapsTo: make.mapsTo },
			select: { id: true },
		});
		if (other)
			throw new ValidationError(
				`This form already asks for ${item.label.toLowerCase()}.`,
			);
	}
	const [count, last] = await Promise.all([
		db.formField.count({ where: { formId: v.formId } }),
		db.formField.findFirst({
			where: { formId: v.formId },
			orderBy: { position: "desc" },
			select: { position: true },
		}),
	]);
	if (count >= MAX_FIELDS)
		throw new ValidationError(`A form can have up to ${MAX_FIELDS} questions.`);
	return db.formField.create({
		data: {
			formId: v.formId,
			label: make.label,
			type: make.type,
			options: make.options,
			required: false,
			mapsTo: make.mapsTo,
			workflowMap: make.workflowMap ?? Prisma.DbNull,
			position: (last?.position ?? -1) + 1,
		},
		select: { id: true },
	});
}

/** Save one question from the builder: words, choices, required, where
 * each answer sends people, and when it's shown. */
export async function _saveField(user: AppUser, input: unknown) {
	requirePermission(user, "forms.manage");
	const v = saveFieldSchema.parse(input);
	const field = await editableField(v.id);
	const fixedChoices =
		field.mapsTo === "gender" || field.mapsTo === "marital_status";
	const options = fixedChoices
		? undefined
		: hasChoices(field.type)
			? parseOptions(v.options.join("\n"))
			: [];
	if (hasChoices(field.type) && options && options.length === 0)
		throw new ValidationError("Add at least one choice.");
	// Workflow questions keep a map; basic questions never get one.
	let workflowMap: Record<string, string> | null = null;
	if (readWorkflowMap(field.workflowMap) !== null) {
		const answers =
			field.type === "single_checkbox" ? ["yes"] : (options ?? []);
		const wanted = Object.entries(v.workflowMap ?? {}).filter(
			([k, w]) => answers.includes(k) && w,
		);
		const ids = [...new Set(wanted.map(([, w]) => w))];
		if (ids.length) {
			const ok = await db.workflow.count({
				where: { id: { in: ids }, deletedAt: null },
			});
			if (ok !== ids.length)
				throw new ValidationError("Pick workflows from the list.");
		}
		workflowMap = Object.fromEntries(wanted);
	}
	let showIf: { fieldId: string; values: string[] } | null = null;
	if (v.showIf) {
		const src = await db.formField.findFirst({
			where: { id: v.showIf.fieldId, formId: field.formId },
			select: { id: true, type: true, options: true, position: true },
		});
		if (!src || src.position >= field.position)
			throw new ValidationError("Pick an earlier question for the condition.");
		const allowed = conditionChoices(src);
		const values = v.showIf.values.filter((x) => allowed.includes(x));
		if (!values.length) throw new ValidationError("Pick at least one answer.");
		showIf = { fieldId: src.id, values };
	}
	await db.formField.update({
		where: { id: v.id },
		data: {
			label: v.label,
			help: v.help,
			required:
				field.type === "heading" ? false : isLocked(field) ? true : v.required,
			...(options ? { options } : {}),
			workflowMap: workflowMap ?? Prisma.DbNull,
			showIf: showIf ?? Prisma.DbNull,
		},
	});
	return { id: v.id, formId: field.formId };
}

/** Drag to reorder: the whole order at once. */
export async function _reorderFields(user: AppUser, input: unknown) {
	requirePermission(user, "forms.manage");
	const v = reorderFieldsSchema.parse(input);
	await liveForm(v.formId);
	const rows = await db.formField.findMany({
		where: { formId: v.formId },
		select: { id: true },
	});
	const have = new Set(rows.map((r) => r.id));
	if (v.ids.length !== have.size || v.ids.some((x) => !have.has(x)))
		throw new ValidationError("The questions changed — reload and try again.");
	await db.$transaction(
		v.ids.map((fid, i) =>
			db.formField.update({ where: { id: fid }, data: { position: i } }),
		),
	);
	// A condition must point at an earlier question; drop any that don't now.
	const after = await db.formField.findMany({
		where: { formId: v.formId },
		select: { id: true, position: true, showIf: true },
	});
	const pos = new Map(after.map((f) => [f.id, f.position]));
	const broken = after.filter((f) => {
		const c = readShowIf(f.showIf);
		return c && (pos.get(c.fieldId) ?? Infinity) >= f.position;
	});
	if (broken.length)
		await db.formField.updateMany({
			where: { id: { in: broken.map((f) => f.id) } },
			data: { showIf: Prisma.DbNull },
		});
	return { formId: v.formId };
}

/** Title + description, typed right on the form in the builder. */
export async function _saveFormBasics(user: AppUser, input: unknown) {
	requirePermission(user, "forms.manage");
	const v = formBasicsSchema.parse(input);
	await liveForm(v.id);
	await db.form.update({
		where: { id: v.id },
		data: { title: v.title, description: v.description },
	});
	return { id: v.id };
}

/** A copy of a form's questions and settings (Private, no responses). */
export async function _copyForm(user: AppUser, input: unknown) {
	requirePermission(user, "forms.manage");
	const { id } = idSchema.parse(input);
	const f = await db.form.findFirst({
		where: { id, deletedAt: null },
		include: { fields: { orderBy: { position: "asc" } } },
	});
	if (!f) throw new NotFoundError("Form", id);
	const copy = await db.$transaction(async (tx) => {
		const made = await tx.form.create({
			data: {
				title: `${f.title} (copy)`.slice(0, 120),
				description: f.description,
				confirmationMessage: f.confirmationMessage,
				requireSignIn: f.requireSignIn,
				notifyStaff: f.notifyStaff,
				tagId: f.tagId,
				workflowId: f.workflowId,
				createdByUserId: user.id,
			},
			select: { id: true },
		});
		const ids = new Map<string, string>();
		for (const x of f.fields) {
			const nf = await tx.formField.create({
				data: {
					formId: made.id,
					label: x.label,
					help: x.help,
					type: x.type,
					options: x.options,
					required: x.required,
					position: x.position,
					mapsTo: x.mapsTo,
					workflowMap: x.workflowMap ?? Prisma.DbNull,
				},
				select: { id: true },
			});
			ids.set(x.id, nf.id);
		}
		// Conditions point at the copied questions.
		for (const x of f.fields) {
			const c = readShowIf(x.showIf);
			const to = c ? ids.get(c.fieldId) : undefined;
			const self = ids.get(x.id);
			if (c && to && self)
				await tx.formField.update({
					where: { id: self },
					data: { showIf: { fieldId: to, values: c.values } },
				});
		}
		return made;
	});
	await audit({
		actorUserId: user.id,
		action: "form.created",
		entityType: "Form",
		entityId: copy.id,
		metadata: { copiedFrom: id },
	});
	return copy;
}

export async function _deleteForm(user: AppUser, input: unknown) {
	requirePermission(user, "forms.manage");
	const { id } = idSchema.parse(input);
	await liveForm(id);
	await db.form.update({
		where: { id },
		data: { deletedAt: new Date(), isOpen: false },
	});
	await audit({
		actorUserId: user.id,
		action: "form.deleted",
		entityType: "Form",
		entityId: id,
	});
	return { id };
}

// ─── Sending ───────────────────────────────────────────────────────────────

export async function _submitForm(
	user: AppUser | null,
	input: unknown,
	now = new Date(),
): Promise<{ id: string; personId: string | null }> {
	const v = submitSchema.parse(input);
	const form = await db.form.findFirst({
		where: { id: v.formId, deletedAt: null },
		select: {
			id: true,
			isOpen: true,
			requireSignIn: true,
			tagId: true,
			workflowId: true,
			fields: {
				orderBy: { position: "asc" },
				select: {
					id: true,
					label: true,
					type: true,
					options: true,
					required: true,
					mapsTo: true,
					workflowMap: true,
					showIf: true,
				},
			},
		},
	});
	if (!form) throw new NotFoundError("Form", v.formId);
	// Private forms (docs/07 § 108): staff who build forms may send a test.
	if (!form.isOpen && !(user && can(user, "forms.manage"))) {
		throw new ConflictError("This form is closed right now.");
	}
	if (form.requireSignIn && !user) {
		throw new ForbiddenError("forms.signin");
	}
	const checked = checkAnswers(form.fields, v.answers);
	if (!checked.ok) {
		throw new ValidationError(checked.message, [
			{ path: [checked.fieldId], message: checked.message },
		]);
	}
	const details = personDetails(form.fields, checked.answers);
	const email = details.email ?? user?.email?.toLowerCase() ?? null;

	const [byEmail, lastHour] = await Promise.all([
		email
			? db.formSubmission.count({
					where: {
						email,
						createdAt: { gte: new Date(now.getTime() - 24 * HOUR) },
					},
				})
			: Promise.resolve(0),
		db.formSubmission.count({
			where: {
				formId: form.id,
				createdAt: { gte: new Date(now.getTime() - HOUR) },
			},
		}),
	]);
	if (byEmail >= DAILY_LIMIT_PER_EMAIL || lastHour >= HOURLY_LIMIT_PER_FORM) {
		throw new ConflictError(
			"We've received a lot of forms just now. Please try again later or call the church office.",
		);
	}

	// Whose record: your own when signed in; otherwise a Visitor record for
	// an adult who gave their name and email. Never a child's.
	let personId: string | null = user?.personId ?? null;
	const birth = details.birthdate
		? new Date(`${details.birthdate}T00:00:00Z`)
		: null;
	if (
		!personId &&
		!user &&
		v.adult &&
		details.first_name &&
		details.last_name &&
		details.email &&
		!isProtectedMinor(birth, now)
	) {
		personId = await guestPersonId(
			{
				firstName: details.first_name.slice(0, 80),
				lastName: details.last_name.slice(0, 80),
				email: details.email,
				phone: details.phone,
				adult: true,
			},
			now,
		);
	}

	const row = await db.formSubmission.create({
		data: {
			formId: form.id,
			personId,
			userId: user?.id ?? null,
			email,
			answers: checked.answers,
		},
		select: { id: true },
	});
	if (personId && form.tagId) {
		await addTagToPeople(db, form.tagId, [personId], {
			createdByUserId: null,
		});
	}
	if (personId) {
		await fillProfileBlanks(
			personId,
			user,
			profileFill(form.fields, checked.answers),
			now,
		);
	}
	// Follow-up (docs/07 §§ 65, 135): the form's own workflow, plus any a
	// workflow question's answer asks for — each once.
	const workflowIds = [
		...new Set([
			...(form.workflowId ? [form.workflowId] : []),
			...workflowsFor(form.fields, checked.answers),
		]),
	];
	if (personId && workflowIds.length) {
		const live = await db.workflow.findMany({
			where: { id: { in: workflowIds }, deletedAt: null, steps: { some: {} } },
			select: { id: true },
		});
		const effects = [];
		for (const w of live) {
			try {
				const r = await addCard({
					workflowId: w.id,
					personId,
					byUserId: null,
					sourceFormId: form.id,
					now,
				});
				effects.push(r.effects);
			} catch (err) {
				// Already on it, or another problem: the response is still saved.
				console.error("[forms] workflow add failed", err);
			}
		}
		if (effects.length) applyEffects(effects);
	}
	return { id: row.id, personId };
}

/**
 * Profile questions (docs/07 § 135) fill only *blank* details, and only on
 * the sender's own record or a Visitor record made from a form / guest
 * sign-up (no account) — never someone's member profile, never a child's.
 */
async function fillProfileBlanks(
	personId: string,
	user: AppUser | null,
	fill: ReturnType<typeof profileFill>,
	now: Date,
) {
	if (!Object.keys(fill).length) return;
	const p = await db.person.findUnique({
		where: { id: personId },
		select: {
			createdVia: true,
			userId: true,
			birthdate: true,
			phone: true,
			gender: true,
			maritalStatus: true,
			anniversary: true,
			addressLine1: true,
			city: true,
		},
	});
	if (!p) return;
	const own = user?.personId === personId;
	const guest = p.createdVia === "guest" && !p.userId;
	if (!own && !guest) return;
	const date = (d: string) => new Date(`${d}T00:00:00Z`);
	const birth = p.birthdate ?? (fill.birthdate ? date(fill.birthdate) : null);
	if (isProtectedMinor(birth, now)) return;
	const data: Prisma.PersonUpdateInput = {};
	if (!p.phone && fill.phone) data.phone = fill.phone.slice(0, 40);
	if (!p.birthdate && fill.birthdate) data.birthdate = date(fill.birthdate);
	if ((!p.gender || p.gender === "unspecified") && fill.gender)
		data.gender = fill.gender;
	if (
		(!p.maritalStatus || p.maritalStatus === "unspecified") &&
		fill.maritalStatus
	)
		data.maritalStatus = fill.maritalStatus;
	if (!p.anniversary && fill.anniversary)
		data.anniversary = date(fill.anniversary);
	if (!p.addressLine1 && !p.city && fill.address) {
		data.addressLine1 = fill.address.line1;
		data.city = fill.address.city;
		data.state = fill.address.state || null;
		data.postalCode = fill.address.postalCode || null;
	}
	if (Object.keys(data).length)
		await db.person.update({ where: { id: personId }, data });
}

// ─── Reviewing ─────────────────────────────────────────────────────────────

export async function _setSubmissionStatus(user: AppUser, input: unknown) {
	requirePermission(user, "forms.submissions");
	const v = submissionStatusSchema.parse(input);
	const row = await db.formSubmission.findUnique({
		where: { id: v.id },
		select: { id: true, formId: true },
	});
	if (!row) throw new NotFoundError("FormSubmission", v.id);
	await db.formSubmission.update({
		where: { id: v.id },
		data:
			v.status === "reviewed"
				? {
						status: "reviewed",
						reviewedByUserId: user.id,
						reviewedAt: new Date(),
					}
				: { status: "new", reviewedByUserId: null, reviewedAt: null },
	});
	return row;
}

export async function _deleteSubmission(user: AppUser, input: unknown) {
	requirePermission(user, "forms.submissions");
	const { id } = idSchema.parse(input);
	const row = await db.formSubmission.findUnique({
		where: { id },
		select: { id: true, formId: true, personId: true },
	});
	if (!row) throw new NotFoundError("FormSubmission", id);
	await db.formSubmission.delete({ where: { id } });
	await audit({
		actorUserId: user.id,
		action: "form.submission_deleted",
		entityType: "FormSubmission",
		entityId: id,
		metadata: { formId: row.formId, personId: row.personId },
	});
	return row;
}

// ─── Form actions ──────────────────────────────────────────────────────────

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

/** Back to a page under /people/forms only. */
function back(formData: FormData, fallback: string): string {
	const b = str(formData, "back");
	return /^\/people\/forms(\/[\w-]+)*(\?[\w=&-]*)?$/.test(b) ? b : fallback;
}

async function run(
	formData: FormData,
	fallback: string,
	fn: (user: AppUser) => Promise<unknown>,
	done?: string,
): Promise<never> {
	const user = await getCurrentUser();
	const to = back(formData, fallback);
	let msg: string | null = null;
	try {
		await fn(user);
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	revalidatePath("/people/forms", "layout");
	const sep = to.includes("?") ? "&" : "?";
	if (msg) redirect(`${to}${sep}msg=${encodeURIComponent(msg)}`);
	redirect(done ? `${to}${sep}done=${encodeURIComponent(done)}` : to);
}

export async function createFormFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let id: string | null = null;
	try {
		id = (await _createForm(user, { title: str(formData, "title") })).id;
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		redirect(`/people/forms?msg=${encodeURIComponent(e.error.message)}`);
	}
	revalidatePath("/people/forms", "layout");
	redirect(
		`/people/forms/${id}?done=${encodeURIComponent("New form made. Add questions from the right, then share it under Settings.")}`,
	);
}

/** Settings tab (`section=settings`) or Automations tab (`automations`). */
export async function saveFormSettingsFormAction(formData: FormData) {
	const id = str(formData, "id");
	const section = str(formData, "section");
	return run(
		formData,
		`/people/forms/${id}`,
		(user) =>
			_saveFormSettings(
				user,
				section === "automations"
					? {
							id,
							tagId: str(formData, "tagId") || null,
							workflowId: str(formData, "workflowId") || null,
						}
					: {
							id,
							confirmationMessage: str(formData, "confirmationMessage"),
							// Private / Link only (docs/07 § 108).
							isOpen: str(formData, "visibility") === "link",
							requireSignIn: formData.get("requireSignIn") === "on",
							notifyStaff: formData.get("notifyStaff") === "on",
						},
			),
		"Saved.",
	);
}

export async function copyFormFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let id: string | null = null;
	try {
		id = (await _copyForm(user, { id: str(formData, "id") })).id;
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		redirect(`/people/forms?msg=${encodeURIComponent(e.error.message)}`);
	}
	revalidatePath("/people/forms", "layout");
	redirect(
		`/people/forms/${id}?done=${encodeURIComponent("Copy made. It's Private until you share it.")}`,
	);
}

// ─── Builder (called from the browser; docs/07 § 135) ──────────────────────

async function call<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
	try {
		const data = await fn();
		revalidatePath("/people/forms", "layout");
		return { ok: true, data };
	} catch (err) {
		return toActionError(err);
	}
}

export async function addPaletteFieldAction(input: unknown) {
	const user = await getCurrentUser();
	return call(() => _addPaletteField(user, input));
}
export async function saveFieldAction(input: unknown) {
	const user = await getCurrentUser();
	return call(() => _saveField(user, input));
}
export async function reorderFieldsAction(input: unknown) {
	const user = await getCurrentUser();
	return call(() => _reorderFields(user, input));
}
export async function removeFieldAction(input: unknown) {
	const user = await getCurrentUser();
	return call(() => _removeField(user, input));
}
export async function saveFormBasicsAction(input: unknown) {
	const user = await getCurrentUser();
	return call(() => _saveFormBasics(user, input));
}

export async function deleteFormFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _deleteForm(user, { id: str(formData, "id") });
	revalidatePath("/people/forms", "layout");
	redirect(`/people/forms?done=${encodeURIComponent("Form deleted.")}`);
}

export async function setSubmissionStatusFormAction(formData: FormData) {
	return run(formData, "/people/forms", (user) =>
		_setSubmissionStatus(user, {
			id: str(formData, "id"),
			status: str(formData, "status"),
		}),
	);
}

export async function deleteSubmissionFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const row = await _deleteSubmission(user, { id: str(formData, "id") });
	revalidatePath("/people/forms", "layout");
	redirect(
		`/people/forms/${row.formId}/responses?done=${encodeURIComponent("Deleted.")}`,
	);
}

export type SubmitFormState = {
	attempt: number;
	error?: string;
	field?: string;
	sent?: boolean;
	/** What they typed, to put back after a problem (React clears the form). */
	values?: Record<string, string | string[]>;
	adult?: boolean;
};

/** The public form (useActionState). Signed in or not. */
export async function submitFormAction(
	prev: SubmitFormState,
	formData: FormData,
): Promise<SubmitFormState> {
	const attempt = prev.attempt + 1;
	// Trap field people never see; bots fill it in. Pretend it worked.
	if (str(formData, "website")) return { attempt, sent: true };
	const formId = str(formData, "formId");
	const answers: Record<string, string | string[]> = {};
	for (const [k, val] of formData.entries()) {
		if (!k.startsWith("q_") || typeof val !== "string") continue;
		const key = k.slice(2);
		const had = answers[key];
		answers[key] =
			had === undefined ? val : Array.isArray(had) ? [...had, val] : [had, val];
	}
	// Checkbox groups always arrive as lists, even with one tick.
	for (const k of formData.getAll("multi").map(String)) {
		const a = answers[k];
		answers[k] = a === undefined ? [] : Array.isArray(a) ? a : [a];
	}
	const user = (await isSignedIn()) ? await getCurrentUser() : null;
	try {
		const { id } = await _submitForm(user, {
			formId,
			answers,
			adult: formData.get("adult") === "on",
		});
		later((origin) => sendNewSubmissionAlert(id, origin));
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "UNKNOWN") throw err;
		const keep = { values: answers, adult: formData.get("adult") === "on" };
		if (e.error.code === "FORBIDDEN")
			return {
				attempt,
				...keep,
				error: "Please sign in to fill in this form.",
			};
		const issue = e.error.issues?.[0];
		return {
			attempt,
			...keep,
			error: issue?.message ?? e.error.message,
			field: issue ? String(issue.path[0] ?? "") : undefined,
		};
	}
	revalidatePath("/people/forms", "layout");
	return { attempt, sent: true };
}

export async function downloadSubmissionsAction(
	formId: string,
	filters: { q?: string; from?: string; to?: string },
) {
	const user = await getCurrentUser();
	try {
		const data = await submissionsCsv(user, String(formId), {
			q: String(filters.q ?? "").slice(0, 200),
			from: String(filters.from ?? ""),
			to: String(filters.to ?? ""),
		});
		return { ok: true as const, data };
	} catch (err) {
		return toActionError(err);
	}
}
