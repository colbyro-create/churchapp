// Reads for workflows (docs/07 § 65). Children's cards show only to people
// with people.read_minors (admins + staff).

import "server-only";
import { Prisma } from "@prisma/client";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { notMinorWhere } from "@/lib/date/minors";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { type DueState, dueState, type StepKind } from "./rules";
import { describeTrigger, type TriggerKind } from "./trigger-rules";
import { workerIds } from "./workers";

const personName = (p: {
	firstName: string;
	nickname: string | null;
	lastName: string;
}) => `${p.nickname || p.firstName} ${p.lastName}`.trim();

const userName = (u: {
	firstName: string | null;
	lastName: string | null;
	email: string;
}) => `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || u.email;

/** Cards this user may see. */
function cardScope(user: AppUser, now: Date): Prisma.WorkflowCardWhereInput {
	return {
		workflow: { deletedAt: null },
		person: {
			deletedAt: null,
			...(can(user, "people.read_minors") ? {} : notMinorWhere(now)),
		},
	};
}

async function userNames(ids: ReadonlyArray<string | null>) {
	const list = [...new Set(ids.filter((x): x is string => !!x))];
	if (!list.length) return new Map<string, string>();
	const users = await db.user.findMany({
		where: { id: { in: list } },
		select: { id: true, firstName: true, lastName: true, email: true },
	});
	return new Map(users.map((u) => [u.id, userName(u)]));
}

/** Who a card can be given to (staff only for a child's card). */
export async function workerChoices(user: AppUser, forMinor = false) {
	requirePermission(user, "workflow.work");
	const w = await workerIds();
	const ids = [...(forMinor ? w.staff : w.all)];
	const users = await db.user.findMany({
		where: { id: { in: ids } },
		select: { id: true, firstName: true, lastName: true, email: true },
	});
	return users
		.map((u) => ({ id: u.id, name: userName(u) }))
		.sort((a, b) => a.name.localeCompare(b.name));
}

export type WorkflowListRow = {
	id: string;
	name: string;
	description: string | null;
	steps: number;
	active: number;
	overdue: number;
	mine: number;
	/** Due today. */
	ready: number;
	unassigned: number;
	/** Start-automatically rules + forms that add people (docs/07 § 135). */
	automations: number;
};

export async function listWorkflows(
	user: AppUser,
	now = new Date(),
): Promise<WorkflowListRow[]> {
	requirePermission(user, "workflow.work");
	const wfs = await db.workflow.findMany({
		where: { deletedAt: null },
		orderBy: { name: "asc" },
		select: {
			id: true,
			name: true,
			description: true,
			_count: { select: { steps: true, triggers: true } },
		},
	});
	const [cards, forms, fields] = await Promise.all([
		db.workflowCard.findMany({
			where: { ...cardScope(user, now), status: "active" },
			select: { workflowId: true, dueAt: true, assigneeUserId: true },
		}),
		db.form.groupBy({
			by: ["workflowId"],
			where: { deletedAt: null, workflowId: { not: null } },
			_count: { _all: true },
		}),
		db.formField.findMany({
			where: { workflowMap: { not: Prisma.DbNull }, form: { deletedAt: null } },
			select: { workflowMap: true },
		}),
	]);
	const autoOf = new Map<string, number>();
	for (const f of forms)
		if (f.workflowId) autoOf.set(f.workflowId, f._count._all);
	for (const f of fields) {
		const m = f.workflowMap;
		if (!m || typeof m !== "object" || Array.isArray(m)) continue;
		for (const wid of new Set(Object.values(m as Record<string, unknown>)))
			if (typeof wid === "string") autoOf.set(wid, (autoOf.get(wid) ?? 0) + 1);
	}
	return wfs.map((w) => {
		const mine = cards.filter((c) => c.workflowId === w.id);
		return {
			id: w.id,
			name: w.name,
			description: w.description,
			steps: w._count.steps,
			active: mine.length,
			overdue: mine.filter((c) => dueState(c.dueAt, now) === "overdue").length,
			mine: mine.filter((c) => c.assigneeUserId === user.id).length,
			ready: mine.filter((c) => dueState(c.dueAt, now) === "today").length,
			unassigned: mine.filter((c) => !c.assigneeUserId).length,
			automations: w._count.triggers + (autoOf.get(w.id) ?? 0),
		};
	});
}

/** Workflows someone can be added to (profile picker, form setting). */
export async function workflowChoices(user: AppUser) {
	if (!can(user, "workflow.work") && !can(user, "forms.manage")) return [];
	return db.workflow.findMany({
		where: { deletedAt: null, steps: { some: {} } },
		orderBy: { name: "asc" },
		select: { id: true, name: true },
	});
}

export type BoardCard = {
	id: string;
	personId: string;
	name: string;
	assignee: string | null;
	mine: boolean;
	dueAt: Date | null;
	due: DueState;
};

export type Board = {
	id: string;
	name: string;
	description: string | null;
	steps: {
		id: string;
		name: string;
		kind: StepKind;
		dueAfterDays: number;
		cards: BoardCard[];
	}[];
	finished: {
		id: string;
		personId: string;
		name: string;
		status: "completed" | "removed";
		at: Date | null;
	}[];
};

export async function getBoard(
	user: AppUser,
	id: string,
	opts: { onlyMine?: boolean; now?: Date } = {},
): Promise<Board | null> {
	requirePermission(user, "workflow.work");
	const now = opts.now ?? new Date();
	const wf = await db.workflow.findFirst({
		where: { id, deletedAt: null },
		select: {
			id: true,
			name: true,
			description: true,
			steps: {
				orderBy: { position: "asc" },
				select: { id: true, name: true, kind: true, dueAfterDays: true },
			},
		},
	});
	if (!wf) return null;
	const personSel = {
		select: { firstName: true, nickname: true, lastName: true },
	} as const;
	const [cards, finished] = await Promise.all([
		db.workflowCard.findMany({
			where: {
				...cardScope(user, now),
				workflowId: id,
				status: "active",
				...(opts.onlyMine ? { assigneeUserId: user.id } : {}),
			},
			orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }],
			select: {
				id: true,
				personId: true,
				stepId: true,
				dueAt: true,
				assigneeUserId: true,
				person: personSel,
			},
		}),
		db.workflowCard.findMany({
			where: {
				...cardScope(user, now),
				workflowId: id,
				status: { in: ["completed", "removed"] },
			},
			orderBy: { completedAt: "desc" },
			take: 20,
			select: {
				id: true,
				personId: true,
				status: true,
				completedAt: true,
				person: personSel,
			},
		}),
	]);
	const names = await userNames(cards.map((c) => c.assigneeUserId));
	return {
		id: wf.id,
		name: wf.name,
		description: wf.description,
		steps: wf.steps.map((s) => ({
			...s,
			cards: cards
				.filter((c) => c.stepId === s.id)
				.map((c) => ({
					id: c.id,
					personId: c.personId,
					name: personName(c.person),
					assignee: c.assigneeUserId
						? (names.get(c.assigneeUserId) ?? null)
						: null,
					mine: c.assigneeUserId === user.id,
					dueAt: c.dueAt,
					due: dueState(c.dueAt, now),
				})),
		})),
		finished: finished.map((c) => ({
			id: c.id,
			personId: c.personId,
			name: personName(c.person),
			status: c.status as "completed" | "removed",
			at: c.completedAt,
		})),
	};
}

export async function getWorkflowSettings(user: AppUser, id: string) {
	requirePermission(user, "workflow.manage");
	const wf = await db.workflow.findFirst({
		where: { id, deletedAt: null },
		select: {
			id: true,
			name: true,
			description: true,
			defaultAssigneeUserId: true,
			steps: {
				orderBy: { position: "asc" },
				select: {
					id: true,
					position: true,
					name: true,
					description: true,
					kind: true,
					dueAfterDays: true,
					assigneeUserId: true,
					emailSubject: true,
					emailBody: true,
					_count: { select: { cards: { where: { status: "active" } } } },
				},
			},
			forms: { where: { deletedAt: null }, select: { id: true, title: true } },
		},
	});
	if (!wf) return null;
	return {
		...wf,
		steps: wf.steps.map(({ _count, ...s }) => ({ ...s, active: _count.cards })),
	};
}

export type CardDetail = {
	id: string;
	status: "active" | "completed" | "removed";
	workflow: { id: string; name: string };
	person: {
		id: string;
		name: string;
		email: string | null;
		phone: string | null;
		minor: boolean;
	};
	step: {
		id: string;
		name: string;
		description: string | null;
		kind: StepKind;
	} | null;
	steps: { id: string; name: string; kind: StepKind }[];
	assigneeUserId: string | null;
	assignee: string | null;
	dueAt: Date | null;
	due: DueState;
	activities: {
		id: string;
		kind: string;
		stepName: string | null;
		note: string | null;
		by: string | null;
		at: Date;
	}[];
};

export async function getCard(
	user: AppUser,
	id: string,
	now = new Date(),
): Promise<CardDetail | null> {
	requirePermission(user, "workflow.work");
	const c = await db.workflowCard.findFirst({
		where: { ...cardScope(user, now), id },
		select: {
			id: true,
			status: true,
			dueAt: true,
			assigneeUserId: true,
			workflow: {
				select: {
					id: true,
					name: true,
					steps: {
						orderBy: { position: "asc" },
						select: { id: true, name: true, kind: true },
					},
				},
			},
			step: {
				select: { id: true, name: true, description: true, kind: true },
			},
			person: {
				select: {
					id: true,
					firstName: true,
					nickname: true,
					lastName: true,
					email: true,
					phone: true,
					birthdate: true,
				},
			},
			activities: {
				orderBy: { createdAt: "desc" },
				take: 100,
				select: {
					id: true,
					kind: true,
					stepName: true,
					note: true,
					userId: true,
					createdAt: true,
				},
			},
		},
	});
	if (!c) return null;
	const names = await userNames([
		c.assigneeUserId,
		...c.activities.map((a) => a.userId),
	]);
	return {
		id: c.id,
		status: c.status,
		workflow: { id: c.workflow.id, name: c.workflow.name },
		person: {
			id: c.person.id,
			name: personName(c.person),
			email: c.person.email,
			phone: c.person.phone,
			minor: isProtectedMinor(c.person.birthdate, now),
		},
		step: c.step,
		steps: c.workflow.steps,
		assigneeUserId: c.assigneeUserId,
		assignee: c.assigneeUserId ? (names.get(c.assigneeUserId) ?? null) : null,
		dueAt: c.dueAt,
		due: dueState(c.dueAt, now),
		activities: c.activities.map((a) => ({
			id: a.id,
			kind: a.kind,
			stepName: a.stepName,
			note: a.note,
			by: a.userId ? (names.get(a.userId) ?? null) : null,
			at: a.createdAt,
		})),
	};
}

export type TaskRow = {
	id: string;
	personId: string;
	name: string;
	workflowId: string;
	workflowName: string;
	stepName: string;
	stepDescription: string | null;
	dueAt: Date | null;
	due: DueState;
};

/** Task steps waiting on this user (the Tasks tab), soonest first. */
export async function listMyTasks(
	user: AppUser,
	now = new Date(),
): Promise<{ mine: TaskRow[]; unassigned: TaskRow[] }> {
	if (!can(user, "workflow.work")) return { mine: [], unassigned: [] };
	const select = {
		id: true,
		personId: true,
		dueAt: true,
		person: { select: { firstName: true, nickname: true, lastName: true } },
		workflow: { select: { id: true, name: true } },
		step: { select: { name: true, description: true } },
	} as const;
	const base = {
		...cardScope(user, now),
		status: "active" as const,
		step: { kind: "task" as const },
	};
	const [mine, unassigned] = await Promise.all([
		db.workflowCard.findMany({
			where: { ...base, assigneeUserId: user.id },
			orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }],
			take: 200,
			select,
		}),
		db.workflowCard.findMany({
			where: { ...base, assigneeUserId: null },
			orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }],
			take: 50,
			select,
		}),
	]);
	const row = (c: (typeof mine)[number]): TaskRow => ({
		id: c.id,
		personId: c.personId,
		name: personName(c.person),
		workflowId: c.workflow.id,
		workflowName: c.workflow.name,
		stepName: c.step?.name ?? "",
		stepDescription: c.step?.description ?? null,
		dueAt: c.dueAt,
		due: dueState(c.dueAt, now),
	});
	return { mine: mine.map(row), unassigned: unassigned.map(row) };
}

/** For Home: how many tasks you have and how many are late. */
export async function countMyTasks(
	user: AppUser,
	now = new Date(),
): Promise<{ total: number; overdue: number } | null> {
	if (!can(user, "workflow.work")) return null;
	const { mine } = await listMyTasks(user, now);
	return {
		total: mine.length,
		overdue: mine.filter((t) => t.due === "overdue").length,
	};
}

/** A person's workflows (their profile). */
export async function listPersonCards(
	user: AppUser,
	personId: string,
	now = new Date(),
) {
	if (!can(user, "workflow.work")) return null;
	const rows = await db.workflowCard.findMany({
		where: { ...cardScope(user, now), personId },
		orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
		take: 20,
		select: {
			id: true,
			status: true,
			dueAt: true,
			workflow: { select: { name: true } },
			step: { select: { name: true } },
		},
	});
	return rows.map((r) => ({
		id: r.id,
		status: r.status,
		workflowName: r.workflow.name,
		stepName: r.step?.name ?? null,
		due: dueState(r.dueAt, now),
		dueAt: r.dueAt,
	}));
}

/** People to add to a workflow (search by name). Children only with read_minors. */
export async function searchPeopleForWorkflow(
	user: AppUser,
	q: string,
	now = new Date(),
): Promise<{ id: string; name: string }[]> {
	requirePermission(user, "workflow.work");
	const term = q.trim();
	if (term.length < 2) return [];
	const rows = await db.person.findMany({
		where: {
			deletedAt: null,
			...(can(user, "people.read_minors") ? {} : notMinorWhere(now)),
			OR: [
				{ firstName: { contains: term, mode: "insensitive" } },
				{ lastName: { contains: term, mode: "insensitive" } },
				{ nickname: { contains: term, mode: "insensitive" } },
			],
		},
		orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
		take: 25,
		select: { id: true, firstName: true, nickname: true, lastName: true },
	});
	return rows.map((p) => ({ id: p.id, name: personName(p) }));
}

// ─── Automations (docs/07 § 124) ───────────────────────────────────────────

export type AutomationRow = {
	id: string;
	kind: TriggerKind;
	text: string;
	/** People it has added so far. */
	added: number;
};

export type AutomationChoices = {
	tags: { id: string; name: string }[];
	groups: { id: string; name: string }[];
	teams: { id: string; name: string }[];
};

/** A workflow's automations, plus what can be picked when adding one. */
export async function getWorkflowAutomations(
	user: AppUser,
	workflowId: string,
): Promise<{ rows: AutomationRow[]; choices: AutomationChoices }> {
	requirePermission(user, "workflow.manage");
	const [triggers, tags, groups, teams] = await Promise.all([
		db.workflowTrigger.findMany({
			where: { workflowId },
			orderBy: { createdAt: "asc" },
			select: {
				id: true,
				kind: true,
				tag: { select: { name: true } },
				group: { select: { name: true } },
				ministry: { select: { name: true } },
				_count: { select: { cards: true } },
			},
		}),
		db.tag.findMany({
			where: { isActive: true },
			orderBy: { name: "asc" },
			select: { id: true, name: true },
		}),
		db.group.findMany({
			where: { deletedAt: null },
			orderBy: { name: "asc" },
			select: { id: true, name: true },
		}),
		db.ministry.findMany({
			where: { isActive: true },
			orderBy: { name: "asc" },
			select: { id: true, name: true },
		}),
	]);
	return {
		rows: triggers.map((t) => ({
			id: t.id,
			kind: t.kind,
			text: describeTrigger(t, {
				tag: t.tag?.name,
				group: t.group?.name,
				team: t.ministry?.name,
			}),
			added: t._count.cards,
		})),
		choices: { tags, groups, teams },
	};
}
