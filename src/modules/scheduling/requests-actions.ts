// Members ask to join a serve team; schedulers approve or decline
// (docs/07 § 61). Also: set how often you want to serve, and accept every
// spot waiting for your reply at once.
//
// Permissions (docs/04):
//   • ask, withdraw, set your own "how often" → serve.self (yourself only)
//   • approve / decline                      → serviceplan.assign
//   • accept all                             → assignment.respond (each spot)
// Asking is for adults; leaders add anyone 18 or under themselves.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { isAdultWithRecord } from "@/modules/groups/chat-access";
import { _createMyRecord } from "@/modules/people/self-record";
import { familyFor } from "@/modules/registrations/family";
import { _respondToAssignment } from "@/modules/service-planning/assignments/actions";
import { serveDecisionLater, serveRequestLater } from "./notify";
import { MAX_PENDING, NOTE_MAX } from "./request-rules";

const id = z.string().min(1);
const askSchema = z.object({
	positionId: id,
	/** Someone else in your household (grown-ups only); defaults to you. */
	personId: id.optional(),
	note: z
		.string()
		.trim()
		.max(NOTE_MAX, `Keep the note under ${NOTE_MAX} characters.`)
		.optional()
		.transform((v) => (v ? v : null)),
});
const idSchema = z.object({ id });
const decideSchema = z.object({ id, approve: z.boolean() });
const frequencySchema = z.object({
	maxPerMonth: z.number().int().min(1).max(8).nullable(),
});

function myPerson(user: AppUser): string {
	requirePermission(user, "serve.self");
	return user.personId as string;
}

export async function _requestToServe(user: AppUser, input: unknown) {
	const self = myPerson(user);
	const v = askSchema.parse(input);
	const personId = v.personId ?? self;
	if (personId !== self) {
		// Only someone in a household where you're a grown-up (docs/07 § 92).
		const family = await familyFor(self);
		if (!family.some((f) => f.id === personId && !f.isSelf)) {
			throw new ForbiddenError("You can only ask for people in your family.");
		}
	}
	if (!(await isAdultWithRecord(personId))) {
		throw new ValidationError(
			personId === self
				? "Signing up to serve in the app is for adults. Ask a team leader to add you."
				: "Only adults can be signed up to serve in the app. A team leader adds volunteers under 18.",
		);
	}
	const position = await db.teamPosition.findFirst({
		where: {
			id: v.positionId,
			isActive: true,
			defaultMinistry: {
				isActive: true,
				showInApp: true,
				acceptsRequests: true,
			},
		},
		select: { id: true, defaultMinistryId: true },
	});
	if (!position?.defaultMinistryId)
		throw new NotFoundError("Position", v.positionId);
	const [onRoster, pending] = await Promise.all([
		db.positionVolunteer.findUnique({
			where: {
				teamPositionId_personId: { teamPositionId: position.id, personId },
			},
			select: { id: true },
		}),
		db.serveRequest.findMany({
			where: { personId, status: "pending" },
			select: { id: true, teamPositionId: true },
		}),
	]);
	if (onRoster) throw new ConflictError("You're already on this team.");
	const same = pending.find((p) => p.teamPositionId === position.id);
	if (same) return { id: same.id, created: false };
	if (pending.length >= MAX_PENDING) {
		throw new ValidationError(
			"You have a few requests waiting already. A leader will be in touch soon.",
		);
	}
	const row = await db.serveRequest.create({
		data: {
			personId,
			ministryId: position.defaultMinistryId,
			teamPositionId: position.id,
			note: v.note,
		},
		select: { id: true },
	});
	await audit({
		actorUserId: user.id,
		action: "serve.requested",
		entityType: "ServeRequest",
		entityId: row.id,
		metadata: {
			teamPositionId: position.id,
			...(personId !== self ? { forPersonId: personId } : {}),
		},
	});
	serveRequestLater(row.id);
	return { id: row.id, created: true };
}

export async function _withdrawServeRequest(user: AppUser, input: unknown) {
	const personId = myPerson(user);
	const v = idSchema.parse(input);
	const r = await db.serveRequest.updateMany({
		where: { id: v.id, personId, status: "pending" },
		data: { status: "withdrawn", decidedAt: new Date() },
	});
	if (!r.count) throw new NotFoundError("ServeRequest", v.id);
	return { id: v.id };
}

/**
 * Approve or decline a request to join. Schedulers decide any request;
 * a team's own leaders decide requests for their team from the members
 * app (docs/07 § 88).
 */
export async function _decideServeRequest(user: AppUser, input: unknown) {
	const scheduler = can(user, "serviceplan.assign");
	if (!scheduler && !user.personId)
		requirePermission(user, "serviceplan.assign");
	const v = decideSchema.parse(input);
	const done = await db.$transaction(async (tx) => {
		const req = await tx.serveRequest.findFirst({
			where: { id: v.id, status: "pending" },
			select: {
				id: true,
				personId: true,
				teamPositionId: true,
				person: { select: { birthdate: true, deletedAt: true } },
				teamPosition: { select: { isActive: true } },
				ministry: { select: { leaders: { select: { personId: true } } } },
			},
		});
		if (!scheduler) {
			requirePermission(user, "team.lead", {
				leaderPersonIds: req?.ministry.leaders.map((l) => l.personId) ?? [],
			});
		}
		if (!req || req.person.deletedAt)
			throw new NotFoundError("ServeRequest", v.id);
		// Children only for those who may see them (docs/07 § 47).
		if (
			isProtectedMinor(req.person.birthdate, new Date()) &&
			!can(user, "people.read_minors")
		) {
			throw new NotFoundError("ServeRequest", v.id);
		}
		if (v.approve) {
			if (!req.teamPosition.isActive) {
				throw new ValidationError(
					"That position was archived. Decline, or restore the position first.",
				);
			}
			await tx.positionVolunteer.upsert({
				where: {
					teamPositionId_personId: {
						teamPositionId: req.teamPositionId,
						personId: req.personId,
					},
				},
				update: {},
				create: { teamPositionId: req.teamPositionId, personId: req.personId },
			});
		}
		await tx.serveRequest.update({
			where: { id: req.id },
			data: {
				status: v.approve ? "approved" : "declined",
				decidedByUserId: user.id,
				decidedAt: new Date(),
			},
		});
		await audit(
			{
				actorUserId: user.id,
				action: v.approve ? "serve.request_approved" : "serve.request_declined",
				entityType: "ServeRequest",
				entityId: req.id,
				metadata: {
					personId: req.personId,
					teamPositionId: req.teamPositionId,
					...(scheduler ? {} : { via: "team_leader" }),
				},
			},
			tx,
		);
		return req.id;
	});
	serveDecisionLater(done);
	return { id: done, approved: v.approve };
}

/** "How often I want to serve" for yourself (docs/07 § 60–61). */
export async function _setMyServingFrequency(user: AppUser, input: unknown) {
	const personId = myPerson(user);
	const v = frequencySchema.parse(input);
	await db.servingPreference.upsert({
		where: { personId },
		update: { maxPerMonth: v.maxPerMonth },
		create: { personId, maxPerMonth: v.maxPerMonth },
	});
	return { maxPerMonth: v.maxPerMonth };
}

/** Accept every upcoming spot still waiting for your reply. */
export async function _acceptAllMine(user: AppUser, now = new Date()) {
	if (!user.personId) return { accepted: 0 };
	const rows = await db.servicePlanAssignment.findMany({
		where: {
			personId: user.personId,
			status: "unconfirmed",
			plan: {
				deletedAt: null,
				event: { deletedAt: null, startsAt: { gte: now } },
			},
		},
		select: { id: true },
	});
	for (const r of rows) {
		await _respondToAssignment(user, {
			assignmentId: r.id,
			response: "confirmed",
		});
	}
	return { accepted: rows.length };
}

// ─── Form actions ──────────────────────────────────────────────────────────

const str = (f: FormData, k: string) => {
	const v = f.get(k);
	return typeof v === "string" ? v : "";
};

function back(formData: FormData, fallback: string): string {
	const b = str(formData, "back");
	return /^\/(my\/serving|services)(\/[\w-]+)*(\?[\w=&-]*)?$/.test(b)
		? b
		: fallback;
}

async function run(
	formData: FormData,
	fallback: string,
	fn: (user: AppUser) => Promise<string | null>,
): Promise<never> {
	const user = await getCurrentUser();
	const to = back(formData, fallback);
	let key = "msg";
	let msg: string | null = null;
	try {
		msg = await fn(user);
		if (msg) key = "done";
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	revalidatePath("/services", "layout");
	revalidatePath("/my", "layout");
	redirect(
		msg
			? `${to}${to.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}`
			: to,
	);
}

export async function requestToServeFormAction(formData: FormData) {
	return run(formData, "/my/serving/join", async (u) => {
		// One request per ticked family member (you by default).
		const people = formData
			.getAll("personId")
			.filter((x): x is string => typeof x === "string" && x !== "");
		if (formData.has("pickedFamily") && !people.length) {
			throw new ValidationError("Choose who's asking to serve.");
		}
		let made = 0;
		for (const personId of people.length ? people : [undefined]) {
			const r = await _requestToServe(u, {
				positionId: str(formData, "positionId"),
				note: str(formData, "note") || undefined,
				...(personId && personId !== u.personId ? { personId } : {}),
			});
			if (r.created) made++;
		}
		return made
			? "Thanks! A team leader will look at your request soon."
			: "You already asked. A team leader will be in touch.";
	});
}

/**
 * Ask to join for someone signed in with no church record yet: their
 * Visitor record is made from the name on their account (they can change
 * it), then the request goes in. docs/07 § 91.
 */
export async function _requestToServeAsNewPerson(
	user: AppUser,
	input: {
		positionId: string;
		note?: string;
		firstName: string;
		lastName: string;
		phone?: string;
	},
) {
	const personId = await _createMyRecord(
		user,
		{
			firstName: input.firstName,
			lastName: input.lastName,
			phone: input.phone,
		},
		"serve_request",
	);
	return _requestToServe(
		{ ...user, personId },
		{ positionId: input.positionId, note: input.note },
	);
}

export async function requestToServeAsNewPersonFormAction(formData: FormData) {
	return run(formData, "/my/serving/join", async (u) => {
		await _requestToServeAsNewPerson(u, {
			positionId: str(formData, "positionId"),
			note: str(formData, "note") || undefined,
			firstName: str(formData, "firstName"),
			lastName: str(formData, "lastName"),
			phone: str(formData, "phone") || undefined,
		});
		return "Thanks! A team leader will look at your request soon.";
	});
}

export async function withdrawServeRequestFormAction(formData: FormData) {
	return run(formData, "/my/serving/join", async (u) => {
		await _withdrawServeRequest(u, { id: str(formData, "id") });
		return "Request withdrawn.";
	});
}

export async function decideServeRequestFormAction(formData: FormData) {
	return run(formData, "/services/teams/requests", async (u) => {
		const r = await _decideServeRequest(u, {
			id: str(formData, "id"),
			approve: str(formData, "approve") === "1",
		});
		return r.approved
			? "Approved — they're on the team now."
			: "Declined. We let them know kindly.";
	});
}

export async function setMyServingFrequencyFormAction(formData: FormData) {
	const raw = str(formData, "maxPerMonth");
	return run(formData, "/my/serving", async (u) => {
		await _setMyServingFrequency(u, { maxPerMonth: raw ? Number(raw) : null });
		return "Saved. Thank you!";
	});
}

export async function acceptAllMineFormAction(formData: FormData) {
	return run(formData, "/my/serving", async (u) => {
		const r = await _acceptAllMine(u);
		return r.accepted
			? `Accepted ${r.accepted} ${r.accepted === 1 ? "spot" : "spots"}. Thank you for serving!`
			: null;
	});
}
