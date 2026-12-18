// Reads for forms (docs/07 § 64).

import "server-only";
import { audit } from "@/lib/audit/log";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
	type FieldDef,
	type FieldType,
	type PersonField,
	readAnswers,
	type StoredAnswer,
} from "./rules";

const nameOf = (p: {
	firstName: string;
	nickname: string | null;
	lastName: string;
}) => `${p.nickname || p.firstName} ${p.lastName}`.trim();

function requireFormsAccess(user: AppUser) {
	if (!can(user, "forms.manage") && !can(user, "forms.submissions"))
		throw new ForbiddenError("forms.manage");
}

export type FormListRow = {
	id: string;
	title: string;
	isOpen: boolean;
	requireSignIn: boolean;
	total: number;
	fresh: number;
	updatedAt: Date;
};

export async function listForms(user: AppUser): Promise<FormListRow[]> {
	requireFormsAccess(user);
	const forms = await db.form.findMany({
		where: { deletedAt: null },
		orderBy: [{ isOpen: "desc" }, { title: "asc" }],
		select: {
			id: true,
			title: true,
			isOpen: true,
			requireSignIn: true,
			updatedAt: true,
			_count: { select: { submissions: true } },
		},
	});
	const fresh = await db.formSubmission.groupBy({
		by: ["formId"],
		where: { status: "new", formId: { in: forms.map((f) => f.id) } },
		_count: { _all: true },
	});
	const freshOf = new Map(fresh.map((r) => [r.formId, r._count._all]));
	return forms.map((f) => ({
		id: f.id,
		title: f.title,
		isOpen: f.isOpen,
		requireSignIn: f.requireSignIn,
		total: f._count.submissions,
		fresh: freshOf.get(f.id) ?? 0,
		updatedAt: f.updatedAt,
	}));
}

/** New responses across every form (Home card / badge). */
export async function countNewResponses(user: AppUser): Promise<number> {
	if (!can(user, "forms.submissions")) return 0;
	return db.formSubmission.count({
		where: { status: "new", form: { deletedAt: null } },
	});
}

export type FormFieldRow = FieldDef & { help: string | null; position: number };

export type FormDetail = {
	id: string;
	title: string;
	description: string | null;
	isOpen: boolean;
	requireSignIn: boolean;
	confirmationMessage: string | null;
	notifyStaff: boolean;
	tagId: string | null;
	workflowId: string | null;
	fields: FormFieldRow[];
	total: number;
	fresh: number;
};

const fieldSelect = {
	id: true,
	label: true,
	help: true,
	type: true,
	options: true,
	required: true,
	mapsTo: true,
	position: true,
} as const;

export async function getForm(
	user: AppUser,
	id: string,
): Promise<FormDetail | null> {
	requireFormsAccess(user);
	const f = await db.form.findFirst({
		where: { id, deletedAt: null },
		select: {
			id: true,
			title: true,
			description: true,
			isOpen: true,
			requireSignIn: true,
			confirmationMessage: true,
			notifyStaff: true,
			tagId: true,
			workflowId: true,
			fields: { orderBy: { position: "asc" }, select: fieldSelect },
			_count: { select: { submissions: true } },
		},
	});
	if (!f) return null;
	const fresh = await db.formSubmission.count({
		where: { formId: id, status: "new" },
	});
	const { _count, ...rest } = f;
	return { ...rest, total: _count.submissions, fresh };
}

export async function tagChoices(user: AppUser) {
	requirePermission(user, "forms.manage");
	return db.tag.findMany({
		where: { isActive: true },
		orderBy: { name: "asc" },
		select: { id: true, name: true },
	});
}

// ─── The form people fill in ───────────────────────────────────────────────

export type PublicForm =
	| { state: "closed"; title: string }
	| {
			state: "open";
			id: string;
			title: string;
			description: string | null;
			requireSignIn: boolean;
			confirmationMessage: string | null;
			fields: (FieldDef & { help: string | null })[];
			/** Has name + email questions, so a signed-out adult gets a record. */
			makesRecord: boolean;
			/** Still Private: only staff are seeing it (docs/07 § 108). */
			isPrivate: boolean;
	  };

/** `preview`: staff opening a Private form to try it (docs/07 § 108). */
export async function getPublicForm(
	id: string,
	opts: { preview?: boolean } = {},
): Promise<PublicForm | null> {
	const f = await db.form.findFirst({
		where: { id, deletedAt: null },
		select: {
			id: true,
			title: true,
			description: true,
			isOpen: true,
			requireSignIn: true,
			confirmationMessage: true,
			fields: { orderBy: { position: "asc" }, select: fieldSelect },
		},
	});
	if (!f) return null;
	if (!f.isOpen && !opts.preview) return { state: "closed", title: f.title };
	const maps = new Set(f.fields.map((x) => x.mapsTo));
	return {
		state: "open",
		id: f.id,
		title: f.title,
		description: f.description,
		requireSignIn: f.requireSignIn,
		confirmationMessage: f.confirmationMessage,
		fields: f.fields,
		makesRecord:
			maps.has("first_name") && maps.has("last_name") && maps.has("email"),
		isPrivate: !f.isOpen,
	};
}

/** Prefill for a signed-in person: their own record's details. */
export async function myPrefill(
	user: AppUser,
): Promise<Partial<Record<PersonField, string>>> {
	if (!user.personId) return { email: user.email };
	const p = await db.person.findUnique({
		where: { id: user.personId },
		select: {
			firstName: true,
			nickname: true,
			lastName: true,
			email: true,
			phone: true,
			birthdate: true,
		},
	});
	if (!p) return { email: user.email };
	return {
		first_name: p.nickname || p.firstName,
		last_name: p.lastName,
		email: p.email ?? user.email,
		...(p.phone ? { phone: p.phone } : {}),
		...(p.birthdate
			? { birthdate: p.birthdate.toISOString().slice(0, 10) }
			: {}),
	};
}

// ─── Responses ─────────────────────────────────────────────────────────────

export type ResponseRow = {
	id: string;
	createdAt: Date;
	status: "new" | "reviewed";
	name: string;
	personId: string | null;
	email: string | null;
	preview: string;
};

const nameFromAnswers = (
	answers: StoredAnswer[],
	fields: { id: string; mapsTo: PersonField | null }[],
) => {
	const pick = (m: PersonField) => {
		const fid = fields.find((f) => f.mapsTo === m)?.id;
		const a = answers.find((x) => x.fieldId === fid);
		return typeof a?.value === "string" ? a.value : "";
	};
	return `${pick("first_name")} ${pick("last_name")}`.trim();
};

export async function listResponses(
	user: AppUser,
	formId: string,
	status: "new" | "reviewed" | "all" = "all",
): Promise<ResponseRow[]> {
	requirePermission(user, "forms.submissions");
	const fields = await db.formField.findMany({
		where: { formId },
		select: { id: true, mapsTo: true, type: true },
	});
	const rows = await db.formSubmission.findMany({
		where: { formId, ...(status === "all" ? {} : { status }) },
		orderBy: { createdAt: "desc" },
		take: 500,
		select: {
			id: true,
			createdAt: true,
			status: true,
			email: true,
			personId: true,
			answers: true,
			person: { select: { firstName: true, nickname: true, lastName: true } },
		},
	});
	return rows.map((r) => {
		const answers = readAnswers(r.answers);
		const typed = nameFromAnswers(answers, fields);
		const first = answers.find(
			(a) =>
				!fields.find((f) => f.id === a.fieldId)?.mapsTo && a.value !== null,
		);
		const preview = first
			? `${first.label}: ${Array.isArray(first.value) ? first.value.join(", ") : first.value}`
			: "";
		return {
			id: r.id,
			createdAt: r.createdAt,
			status: r.status,
			name: r.person ? nameOf(r.person) : typed || r.email || "Someone",
			personId: r.personId,
			email: r.email,
			preview: preview.length > 120 ? `${preview.slice(0, 117)}…` : preview,
		};
	});
}

export type ResponseDetail = {
	id: string;
	formId: string;
	formTitle: string;
	createdAt: Date;
	status: "new" | "reviewed";
	reviewedAt: Date | null;
	reviewedBy: string | null;
	person: { id: string; name: string } | null;
	email: string | null;
	signedIn: boolean;
	answers: StoredAnswer[];
};

/** One response. Reading it is audited (answers can be personal). */
export async function getResponse(
	user: AppUser,
	id: string,
): Promise<ResponseDetail | null> {
	requirePermission(user, "forms.submissions");
	const r = await db.formSubmission.findUnique({
		where: { id },
		select: {
			id: true,
			formId: true,
			createdAt: true,
			status: true,
			reviewedAt: true,
			reviewedByUserId: true,
			email: true,
			userId: true,
			answers: true,
			form: { select: { title: true, deletedAt: true } },
			person: {
				select: {
					id: true,
					firstName: true,
					nickname: true,
					lastName: true,
					deletedAt: true,
				},
			},
		},
	});
	if (!r || r.form.deletedAt) return null;
	const reviewer = r.reviewedByUserId
		? await db.user.findUnique({
				where: { id: r.reviewedByUserId },
				select: { firstName: true, lastName: true },
			})
		: null;
	await audit({
		actorUserId: user.id,
		action: "form.submission_viewed",
		entityType: "FormSubmission",
		entityId: r.id,
		metadata: { formId: r.formId },
	});
	return {
		id: r.id,
		formId: r.formId,
		formTitle: r.form.title,
		createdAt: r.createdAt,
		status: r.status,
		reviewedAt: r.reviewedAt,
		reviewedBy: reviewer
			? `${reviewer.firstName ?? ""} ${reviewer.lastName ?? ""}`.trim() ||
				"Staff"
			: null,
		person:
			r.person && !r.person.deletedAt
				? { id: r.person.id, name: nameOf(r.person) }
				: null,
		email: r.email,
		signedIn: r.userId !== null,
		answers: readAnswers(r.answers),
	};
}

/** Forms a person sent (their profile). */
export async function listPersonResponses(user: AppUser, personId: string) {
	if (!can(user, "forms.submissions")) return [];
	const rows = await db.formSubmission.findMany({
		where: { personId, form: { deletedAt: null } },
		orderBy: { createdAt: "desc" },
		take: 20,
		select: {
			id: true,
			formId: true,
			createdAt: true,
			status: true,
			form: { select: { title: true } },
		},
	});
	return rows.map((r) => ({
		id: r.id,
		formId: r.formId,
		title: r.form.title,
		createdAt: r.createdAt,
		status: r.status,
	}));
}

export type { FieldType };
