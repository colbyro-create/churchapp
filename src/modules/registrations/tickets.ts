// QR tickets (docs/07 § 114). Each registration (#1042) has a short code;
// its QR opens /t/<code>. A leader who scans it (iPad camera app) gets a
// "Check in these people" page; the family sees their ticket. Leaders
// can also type the code on the Check-in tab.

import "server-only";
import { randomInt } from "node:crypto";
import QRCode from "qrcode";
import { audit } from "@/lib/audit/log";
import { ConflictError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { siteOrigin } from "@/lib/site-origin";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { qrPath } from "@/modules/groups/qr-rules";
import { familyFor } from "./family";
import { infoEventSelect, ownSelect, regInfo } from "./info";
import { makeTicketCode, normalizeTicket } from "./options-rules";
import { ticketCheckInSchema } from "./schema";

/** Give an older registration a code (made before tickets existed). */
export async function ensureTicketCode(submissionId: string): Promise<string> {
	for (let i = 0; i < 5; i++) {
		const code = makeTicketCode(randomInt);
		const n = await db.registrationSubmission.updateMany({
			where: { id: submissionId, ticketCode: null },
			data: { ticketCode: code },
		});
		if (n.count) return code;
		const now = await db.registrationSubmission.findUnique({
			where: { id: submissionId },
			select: { ticketCode: true },
		});
		if (now?.ticketCode) return now.ticketCode;
	}
	throw new ConflictError("Couldn't make a ticket code — try again.");
}

export type TicketQr = { url: string; size: number; path: string };

/** The QR as an SVG path, drawn on the server. */
export async function ticketQr(code: string): Promise<TicketQr> {
	const url = `${await siteOrigin()}/t/${code}`;
	const { modules } = QRCode.create(url, { errorCorrectionLevel: "M" });
	let bits = "";
	for (let i = 0; i < modules.data.length; i++)
		bits += modules.data[i] ? "1" : "0";
	return { url, size: modules.size, path: qrPath(modules.size, bits) };
}

export type TicketView = {
	code: string;
	submissionId: string;
	number: number;
	registrationId: string;
	registrationName: string;
	awaiting: boolean;
	declined: boolean;
	/** Leaders (registration.edit) see Check in buttons. */
	canCheckIn: boolean;
	people: {
		registrantId: string;
		name: string;
		status: string;
		selection: string | null;
		checkedInAt: Date | null;
	}[];
};

/**
 * The ticket for this code: leaders with registration.edit see everyone on
 * it; the family who signed up sees their own. Anyone else: null.
 */
export async function getTicket(
	user: AppUser,
	rawCode: string,
): Promise<TicketView | null> {
	const code = normalizeTicket(rawCode);
	if (!code) return null;
	const sub = await db.registrationSubmission.findFirst({
		where: { ticketCode: code, registration: { deletedAt: null } },
		select: {
			id: true,
			number: true,
			awaitingApprovalSince: true,
			declinedAt: true,
			signedUpByUserId: true,
			registration: {
				select: { id: true, ...ownSelect, event: { select: infoEventSelect } },
			},
			registrants: {
				where: { status: { in: ["confirmed", "waitlisted"] } },
				orderBy: { createdAt: "asc" },
				select: {
					id: true,
					personId: true,
					status: true,
					checkedInAt: true,
					selectionType: { select: { name: true } },
					person: {
						select: {
							firstName: true,
							nickname: true,
							lastName: true,
							birthdate: true,
						},
					},
				},
			},
		},
	});
	if (!sub) return null;
	const leader = can(user, "registration.edit");
	const familyIds = new Set((await familyFor(user.personId)).map((m) => m.id));
	if (!leader) {
		const mine =
			sub.signedUpByUserId === user.id ||
			sub.registrants.some((x) => familyIds.has(x.personId));
		if (!mine) return null;
	}
	return {
		code,
		submissionId: sub.id,
		number: sub.number,
		registrationId: sub.registration.id,
		registrationName: regInfo(sub.registration).name,
		awaiting: Boolean(sub.awaitingApprovalSince),
		declined: Boolean(sub.declinedAt),
		canCheckIn: leader,
		people: sub.registrants.map((x) => ({
			registrantId: x.id,
			// Leaders without people.read_minors don't see children's names;
			// the family always sees their own.
			name:
				leader &&
				!can(user, "people.read_minors") &&
				isProtectedMinor(x.person.birthdate, new Date()) &&
				!familyIds.has(x.personId)
					? "Child (hidden)"
					: `${x.person.nickname || x.person.firstName} ${x.person.lastName}`,
			status: x.status,
			selection: x.selectionType?.name ?? null,
			checkedInAt: x.checkedInAt,
		})),
	};
}

/** Check in everyone confirmed on a ticket (or just the ones picked). */
export async function _checkInTicket(
	user: AppUser,
	input: unknown,
): Promise<{ count: number; registrationId: string }> {
	const f = ticketCheckInSchema.parse(input);
	requirePermission(user, "registration.edit");
	const code = normalizeTicket(f.code);
	if (!code) throw new NotFoundError("Ticket", f.code);
	const sub = await db.registrationSubmission.findFirst({
		where: { ticketCode: code, registration: { deletedAt: null } },
		select: {
			id: true,
			registrationId: true,
			awaitingApprovalSince: true,
			declinedAt: true,
		},
	});
	if (!sub) throw new NotFoundError("Ticket", code);
	if (sub.awaitingApprovalSince) {
		throw new ConflictError("This registration is still waiting for approval.");
	}
	if (sub.declinedAt)
		throw new ConflictError("This registration was declined.");
	const n = await db.registrant.updateMany({
		where: {
			submissionId: sub.id,
			status: "confirmed",
			checkedInAt: null,
			...(f.registrantIds?.length ? { id: { in: f.registrantIds } } : {}),
		},
		data: { checkedInAt: new Date(), checkedInByUserId: user.id },
	});
	await audit({
		actorUserId: user.id,
		action: "registration.ticket_checked_in",
		entityType: "Registration",
		entityId: sub.registrationId,
		metadata: { submissionId: sub.id, count: n.count },
	});
	return { count: n.count, registrationId: sub.registrationId };
}
