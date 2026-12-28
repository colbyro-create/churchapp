// Reads for forms (docs/07 § 64).

import "server-only";
import { audit } from "@/lib/audit/log";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { toCsv } from "@/modules/people-export/csv";
import {
	countAutomations,
	displayAnswer,
	type FieldDef,
	type FieldType,
	isLocked,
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
	createdAt: Date;
	/** Tag + whole-form workflow + each workflow an answer can start. */
	automations: number;
	lastSubmission: Date | null;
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
			createdAt: true,
			tagId: true,
			workflowId: true,
			fields: { select: { workflowMap: true } },
			_count: { select: { submissions: true } },
		},
	});
	const ids = forms.map((f) => f.id);
	const [fresh, last] = await Promise.all([
		db.formSubmission.groupBy({
			by: ["formId"],
			where: { status: "new", formId: { in: ids } },
			_count: { _all: true },
		}),
		db.formSubmission.groupBy({
			by: ["formId"],
			where: { formId: { in: ids } },
			_max: { createdAt: true },
		}),
	]);
	const freshOf = new Map(fresh.map((r) => [r.formId, r._count._all]));
	const lastOf = new Map(last.map((r) => [r.formId, r._max.createdAt]));
	return forms.map((f) => ({
		id: f.id,
		title: f.title,
		isOpen: f.isOpen,
		requireSignIn: f.requireSignIn,
		total: f._count.submissions,
		fresh: freshOf.get(f.id) ?? 0,
		updatedAt: f.updatedAt,
		createdAt: f.createdAt,
		automations: countAutomations(f),
		lastSubmission: lastOf.get(f.id) ?? null,
	}));
}

/** New responses across every form (Home card / badge). */
export async function countNewResponses(user: AppUser): Promise<number> {
	if (!can(user, "forms.submissions")) return 0;
	return db.formSubmission.count({
		where: { status: "new", form: { deletedAt: null } },
	});
}

export type FormFieldRow = FieldDef & {
	help: string | null;
	position: number;
	workflowMap: unknown;
	showIf: unknown;
};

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
	workflowMap: true,
	showIf: true,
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
			// Never send workflow ids to the public page.
			fields: {
				orderBy: { position: "asc" },
				select: { ...fieldSelect, workflowMap: false },
			},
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

// ─── Submissions table (docs/07 § 135) ─────────────────────────────────────

export type SubmissionFilters = { q?: string; from?: string; to?: string };

export type SubmissionTable = {
	columns: { id: string; label: string }[];
	rows: {
		id: string;
		createdAt: Date;
		status: "new" | "reviewed";
		firstName: string;
		lastName: string;
		email: string;
		personId: string | null;
		cells: Record<string, string>;
	}[];
	/** All responses before search / dates. */
	total: number;
};

const DAY = 86_400_000;
/** A Central-time calendar day → [start, end) in UTC (CST/CDT safe). */
function dayStart(ymd: string): Date | null {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
	const noonUtc = new Date(`${ymd}T12:00:00Z`);
	const hour = Number(
		new Intl.DateTimeFormat("en-US", {
			hour: "numeric",
			hourCycle: "h23",
			timeZone: "America/Chicago",
		}).format(noonUtc),
	);
	// Chicago midnight = UTC midnight + (12 - local noon hour) hours.
	return new Date(Date.parse(`${ymd}T00:00:00Z`) + (12 - hour) * 3600_000);
}

async function buildTable(
	formId: string,
	f: SubmissionFilters,
): Promise<SubmissionTable> {
	const fields = await db.formField.findMany({
		where: { formId },
		orderBy: { position: "asc" },
		select: { id: true, label: true, type: true, mapsTo: true },
	});
	const from = f.from ? dayStart(f.from) : null;
	const toDay = f.to ? dayStart(f.to) : null;
	const to = toDay ? new Date(toDay.getTime() + DAY) : null;
	const [total, subs] = await Promise.all([
		db.formSubmission.count({ where: { formId } }),
		db.formSubmission.findMany({
			where: {
				formId,
				...(from || to
					? {
							createdAt: {
								...(from ? { gte: from } : {}),
								...(to ? { lt: to } : {}),
							},
						}
					: {}),
			},
			orderBy: { createdAt: "desc" },
			take: 2000,
			select: {
				id: true,
				createdAt: true,
				status: true,
				email: true,
				personId: true,
				answers: true,
				person: { select: { firstName: true, nickname: true, lastName: true } },
			},
		}),
	]);
	const columns = fields
		.filter((x) => x.type !== "heading" && !isLocked(x))
		.map((x) => ({ id: x.id, label: x.label }));
	const fieldOf = (m: PersonField) => fields.find((x) => x.mapsTo === m)?.id;
	const q = (f.q ?? "").trim().toLowerCase();
	const rows = subs
		.map((r) => {
			const answers = readAnswers(r.answers);
			const typed = (m: PersonField) => {
				const v = answers.find((a) => a.fieldId === fieldOf(m))?.value;
				return typeof v === "string" ? v : "";
			};
			const cells: Record<string, string> = {};
			for (const c of columns) {
				const a = answers.find((x) => x.fieldId === c.id);
				cells[c.id] = a ? displayAnswer(a) : "—";
			}
			return {
				id: r.id,
				createdAt: r.createdAt,
				status: r.status,
				firstName: r.person
					? r.person.nickname || r.person.firstName
					: typed("first_name"),
				lastName: r.person ? r.person.lastName : typed("last_name"),
				email: r.email ?? typed("email"),
				personId: r.personId,
				cells,
			};
		})
		.filter(
			(r) =>
				!q ||
				[r.firstName, r.lastName, r.email, ...Object.values(r.cells)]
					.join(" ")
					.toLowerCase()
					.includes(q),
		);
	return { columns, rows, total };
}

/** Every response in a table, one column per question. Answers can be
 * personal, so each look is audited (once per form per half hour). */
export async function listSubmissionTable(
	user: AppUser,
	formId: string,
	f: SubmissionFilters = {},
): Promise<SubmissionTable> {
	requirePermission(user, "forms.submissions");
	const recent = await db.auditLog.findFirst({
		where: {
			actorUserId: user.id,
			action: "form.submissions_listed",
			entityId: formId,
			createdAt: { gte: new Date(Date.now() - 30 * 60_000) },
		},
		select: { id: true },
	});
	if (!recent)
		await audit({
			actorUserId: user.id,
			action: "form.submissions_listed",
			entityType: "Form",
			entityId: formId,
			metadata: {},
		});
	return buildTable(formId, f);
}

/** The same table as a CSV file (formula-safe). Audited every time. */
export async function submissionsCsv(
	user: AppUser,
	formId: string,
	f: SubmissionFilters = {},
): Promise<{ csv: string; filename: string }> {
	requirePermission(user, "forms.submissions");
	const form = await db.form.findFirst({
		where: { id: formId, deletedAt: null },
		select: { title: true },
	});
	if (!form) throw new ForbiddenError("forms.submissions");
	const t = await buildTable(formId, f);
	const when = new Intl.DateTimeFormat("en-US", {
		dateStyle: "short",
		timeStyle: "short",
		timeZone: "America/Chicago",
	});
	const rows = [
		[
			"First name",
			"Last name",
			"Email",
			"Submitted at",
			...t.columns.map((c) => c.label),
		],
		...t.rows.map((r) => [
			r.firstName,
			r.lastName,
			r.email,
			when.format(r.createdAt),
			...t.columns.map((c) => (r.cells[c.id] === "—" ? "" : r.cells[c.id])),
		]),
	];
	await audit({
		actorUserId: user.id,
		action: "form.submissions_exported",
		entityType: "Form",
		entityId: formId,
		metadata: { rows: t.rows.length },
	});
	const slug =
		form.title
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, "")
			.slice(0, 40) || "form";
	return { csv: toCsv(rows), filename: `${slug}-responses.csv` };
}

export type { FieldType };
