// Forms (docs/07 § 64).
//
// Permissions:
//   • build: _createForm, _saveFormSettings, _addField, _updateField,
//     _moveField, _removeField, _deleteForm → forms.manage (admin + staff)
//   • review: _setSubmissionStatus, _deleteSubmission → forms.submissions
//   • send: _submitForm → anyone while the form is open (signed-in people
//     only when the form says so). No account needed, so it's guarded by a
//     hidden trap field, per-email and per-form limits, and full checks of
//     every answer. Signed-out senders get a Visitor record only when they
//     give their name + email and confirm they're 18 or older.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError } from "@/lib/actions/result";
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
import {
	checkAnswers,
	DAILY_LIMIT_PER_EMAIL,
	type FieldDef,
	HOURLY_LIMIT_PER_FORM,
	hasChoices,
	MAX_FIELDS,
	PERSON_FIELDS,
	parseOptions,
	personDetails,
	TEMPLATES,
} from "./rules";
import {
	addFieldSchema,
	createFormSchema,
	formSettingsSchema,
	idSchema,
	moveFieldSchema,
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
	const { template } = createFormSchema.parse(input);
	const t = TEMPLATES.find((x) => x.key === template) ?? TEMPLATES[3];
	const form = await db.form.create({
		data: {
			title: t.title,
			description: t.description || null,
			confirmationMessage: t.confirmationMessage,
			createdByUserId: user.id,
			fields: {
				create: t.fields.map((f, i) => ({
					label: f.label,
					help: f.help ?? null,
					type: f.type,
					options: f.options,
					required: f.required,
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
		metadata: { template },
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
		select: { id: true, formId: true, form: { select: { deletedAt: true } } },
	});
	if (!field || field.form.deletedAt)
		throw new NotFoundError("FormField", v.id);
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
		select: { formId: true },
	});
	if (!field) throw new NotFoundError("FormField", id);
	// Past answers keep the question's words, so removing is safe.
	await db.formField.delete({ where: { id } });
	return { formId: field.formId };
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
	// Follow-up (docs/07 § 65): start them on the form's workflow.
	if (personId && form.workflowId) {
		try {
			const r = await addCard({
				workflowId: form.workflowId,
				personId,
				byUserId: null,
				sourceFormId: form.id,
				now,
			});
			applyEffects([r.effects]);
		} catch (err) {
			// The response is saved; a workflow problem mustn't lose it.
			console.error("[forms] workflow add failed", err);
		}
	}
	return { id: row.id, personId };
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

const fieldInput = (formData: FormData) => ({
	label: str(formData, "label"),
	help: str(formData, "help"),
	type: str(formData, "type"),
	optionsText: str(formData, "optionsText"),
	required: formData.get("required") === "on",
	mapsTo: str(formData, "mapsTo") || null,
});

export async function createFormFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let id: string | null = null;
	try {
		id = (await _createForm(user, { template: str(formData, "template") })).id;
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		redirect(`/people/forms?msg=${encodeURIComponent(e.error.message)}`);
	}
	revalidatePath("/people/forms", "layout");
	redirect(
		`/people/forms/${id}?done=${encodeURIComponent("Form made. It's closed until you open it.")}`,
	);
}

export async function saveFormSettingsFormAction(formData: FormData) {
	const id = str(formData, "id");
	return run(
		formData,
		`/people/forms/${id}`,
		(user) =>
			_saveFormSettings(user, {
				id,
				title: str(formData, "title"),
				description: str(formData, "description"),
				confirmationMessage: str(formData, "confirmationMessage"),
				// Private / Link only (docs/07 § 108).
				isOpen: str(formData, "visibility") === "link",
				requireSignIn: formData.get("requireSignIn") === "on",
				notifyStaff: formData.get("notifyStaff") === "on",
				tagId: str(formData, "tagId") || null,
				workflowId: str(formData, "workflowId") || null,
			}),
		"Saved.",
	);
}

export async function addFieldFormAction(formData: FormData) {
	const formId = str(formData, "formId");
	return run(
		formData,
		`/people/forms/${formId}`,
		(user) => _addField(user, { formId, ...fieldInput(formData) }),
		"Question added.",
	);
}

export async function updateFieldFormAction(formData: FormData) {
	return run(
		formData,
		"/people/forms",
		(user) =>
			_updateField(user, { id: str(formData, "id"), ...fieldInput(formData) }),
		"Saved.",
	);
}

export async function moveFieldFormAction(formData: FormData) {
	return run(formData, "/people/forms", (user) =>
		_moveField(user, { id: str(formData, "id"), dir: str(formData, "dir") }),
	);
}

export async function removeFieldFormAction(formData: FormData) {
	return run(formData, "/people/forms", (user) =>
		_removeField(user, { id: str(formData, "id") }),
	);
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
