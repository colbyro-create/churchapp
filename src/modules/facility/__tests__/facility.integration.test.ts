// Facility requests against a real database (docs/07 § 52).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_approveFacilityRequest,
	_declineFacilityRequest,
	_submitFacilityRequest,
} from "../actions";
import { facilityReviewers, sendFacilityReceived } from "../notify";
import {
	countPendingFacilityRequests,
	getFacilityRequest,
	listFacilityRequests,
} from "../queries";

const base = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "t@d",
	campusId: "seed-campus-main",
};
const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};
const now = new Date("2026-12-11T15:00:00Z");
const form = {
	name: "Ann Smith",
	email: "Ann@Example.com",
	phone: "(979) 555-0101",
	organization: "",
	eventName: "Smith baby shower",
	description: "Family baby shower",
	expectedCount: "40",
	startDate: "2027-01-09",
	endDate: "",
	startTime: "14:00",
	endTime: "17:00",
	resourceIds: ["fr-hall"],
	notes: "",
};

beforeEach(async () => {
	await resetTestDb();
	await db.calendar.create({
		data: {
			id: "fr-cal",
			name: "Facility rentals",
			color: "#8A5A9E",
			isPublic: true,
		},
	});
	await db.resource.create({
		data: { id: "fr-hall", campusId: "seed-campus-main", name: "FR Hall" },
	});
});
afterAll(disconnectTestDb);

const approve = (id: string, extra: Record<string, unknown> = {}) =>
	_approveFacilityRequest(admin, {
		id,
		calendarId: "fr-cal",
		eventName: "Smith baby shower",
		resourceIds: ["fr-hall"],
		...extra,
	});

describe("sending a request (public form)", () => {
	it("saves it, tidied, with no sign-in", async () => {
		const { id } = await _submitFacilityRequest(form, now);
		const r = await db.facilityRequest.findUniqueOrThrow({ where: { id } });
		expect(r).toMatchObject({
			status: "pending",
			email: "ann@example.com",
			organization: null,
			expectedCount: 40,
			endDate: null,
			resourceIds: ["fr-hall"],
			submittedByUserId: null,
		});
	});

	it("rejects past dates, bad times and unknown rooms", async () => {
		await expect(
			_submitFacilityRequest({ ...form, startDate: "2026-12-01" }, now),
		).rejects.toThrow(/hasn't passed/);
		await expect(
			_submitFacilityRequest({ ...form, endTime: "13:00" }, now),
		).rejects.toThrow(/after the start/);
		await expect(
			_submitFacilityRequest({ ...form, resourceIds: ["nope"] }, now),
		).rejects.toThrow();
		await expect(
			_submitFacilityRequest({ ...form, email: "not-an-email" }, now),
		).rejects.toThrow();
	});

	it("takes 3 a day from one email", async () => {
		for (let i = 0; i < 3; i++) await _submitFacilityRequest(form, now);
		await expect(_submitFacilityRequest(form, now)).rejects.toThrow(
			/several requests/,
		);
	});
});

describe("reviewing", () => {
	it("only calendar approvers can list or decide", async () => {
		const { id } = await _submitFacilityRequest(form, now);
		await expect(
			listFacilityRequests(member, "pending"),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(approve(id).then(() => null)).resolves.toBeNull();
		await expect(
			_declineFacilityRequest(member, { id }),
		).rejects.toBeInstanceOf(ForbiddenError);
		expect(await countPendingFacilityRequests(admin)).toBe(0);
	});

	it("approving puts a private event on the calendar with the room", async () => {
		const { id } = await _submitFacilityRequest(form, now);
		expect(
			(await listFacilityRequests(admin, "pending")).map((r) => r.id),
		).toEqual([id]);
		const { eventId } = await approve(id);
		const e = await db.event.findUniqueOrThrow({
			where: { id: eventId },
			include: { resources: true },
		});
		expect(e).toMatchObject({
			name: "Smith baby shower",
			calendarId: "fr-cal",
			hideFromPublic: true,
			approvalStatus: "approved",
		});
		expect(e.resources.map((x) => x.resourceId)).toEqual(["fr-hall"]);
		// 2 PM Central = 20:00 UTC in January.
		expect(e.startsAt.toISOString()).toBe("2027-01-09T20:00:00.000Z");
		const r = await db.facilityRequest.findUniqueOrThrow({ where: { id } });
		expect(r).toMatchObject({
			status: "approved",
			eventId,
			decidedByUserId: admin.id,
		});
		expect(
			await db.auditLog.count({
				where: { action: "facility.approved", entityId: id },
			}),
		).toBe(1);
		await expect(approve(id)).rejects.toThrow(/already decided/);
	});

	it("can be made public", async () => {
		const { id } = await _submitFacilityRequest(form, now);
		const { eventId } = await approve(id, { isPublic: true });
		expect(
			(await db.event.findUniqueOrThrow({ where: { id: eventId } }))
				.hideFromPublic,
		).toBe(false);
	});

	it("warns about a booked room; Book anyway goes ahead", async () => {
		const first = await _submitFacilityRequest(form, now);
		await approve(first.id);
		const second = await _submitFacilityRequest(
			{
				...form,
				email: "bob@example.com",
				startTime: "15:00",
				endTime: "18:00",
			},
			now,
		);
		const detail = await getFacilityRequest(admin, second.id);
		expect(detail?.conflicts[0]).toContain("FR Hall");
		await expect(approve(second.id)).rejects.toThrow(/already booked/);
		expect(
			(await db.facilityRequest.findUniqueOrThrow({ where: { id: second.id } }))
				.status,
		).toBe("pending");
		await approve(second.id, { allowConflicts: true });
	});

	it("declining keeps a note for the requester and makes no event", async () => {
		const { id } = await _submitFacilityRequest(form, now);
		await _declineFacilityRequest(admin, {
			id,
			note: "We're booked that day.",
		});
		const r = await db.facilityRequest.findUniqueOrThrow({ where: { id } });
		expect(r).toMatchObject({
			status: "declined",
			decisionNote: "We're booked that day.",
			eventId: null,
		});
		expect(await db.event.count({ where: { name: "Smith baby shower" } })).toBe(
			0,
		);
	});

	it("alerts admins and staff (not members) about a new request", async () => {
		const { id } = await _submitFacilityRequest(form, now);
		const ids = (await facilityReviewers()).map((u) => u.id);
		expect(ids).toContain("seed-user-admin");
		expect(ids).not.toContain("seed-user-member");
		const sent = await sendFacilityReceived(id, "https://x.test", null);
		expect(sent.reviewerIds).toEqual(ids);
	});
});
