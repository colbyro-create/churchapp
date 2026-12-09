import { describe, expect, it } from "vitest";
import { approvalColumns, statusOnSave } from "../approval";
import {
	type Booking,
	endOf,
	findConflicts,
	overlaps,
	searchWindow,
} from "../rooms/conflicts";

const t = (s: string, e?: string) => ({
	startsAt: new Date(`2027-01-06T${s}:00Z`),
	endsAt: e ? new Date(`2027-01-06T${e}:00Z`) : null,
});
const booking = (
	over: Partial<Booking> & { s: string; e?: string },
): Booking => ({
	eventId: "ev1",
	eventName: "Youth night",
	resourceId: "hall",
	resourceName: "Fellowship Hall",
	...t(over.s, over.e),
	...over,
});

describe("overlaps", () => {
	it("touching edges don't clash", () => {
		expect(overlaps(t("18:00", "19:00"), t("19:00", "20:00"))).toBe(false);
	});
	it("partial overlap clashes", () => {
		expect(overlaps(t("18:00", "19:30"), t("19:00", "20:00"))).toBe(true);
	});
	it("an event with no end holds the room an hour", () => {
		expect(endOf(t("18:00")).toISOString()).toBe("2027-01-06T19:00:00.000Z");
		expect(overlaps(t("18:00"), t("18:30", "18:45"))).toBe(true);
		expect(overlaps(t("18:00"), t("19:00", "20:00"))).toBe(false);
	});
});

describe("findConflicts", () => {
	it("only rooms being booked count", () => {
		const b = [booking({ s: "18:00", e: "20:00", resourceId: "kids" })];
		expect(findConflicts([t("19:00", "20:00")], ["hall"], b)).toEqual([]);
	});
	it("lists each clashing event once per room, earliest first", () => {
		const b = [
			booking({ s: "19:30", e: "21:00", eventId: "late", eventName: "Late" }),
			booking({ s: "17:00", e: "19:15", eventId: "early", eventName: "Early" }),
			booking({ s: "17:00", e: "19:15", eventId: "early", eventName: "Early" }),
		];
		const c = findConflicts([t("19:00", "20:00")], ["hall"], b);
		expect(c.map((x) => x.eventId)).toEqual(["early", "late"]);
		expect(c[0].resourceName).toBe("Fellowship Hall");
	});
	it("checks every date of a repeating event", () => {
		const weekLater = {
			startsAt: new Date("2027-01-13T19:00:00Z"),
			endsAt: new Date("2027-01-13T20:00:00Z"),
		};
		const b = [
			booking({
				s: "00:00",
				startsAt: new Date("2027-01-13T18:00:00Z"),
				endsAt: new Date("2027-01-13T19:30:00Z"),
			}),
		];
		expect(
			findConflicts([t("19:00", "20:00"), weekLater], ["hall"], b),
		).toHaveLength(1);
	});
	it("search window spans every date", () => {
		const w = searchWindow([t("19:00", "20:00"), t("08:00")]);
		expect(w.from.toISOString()).toBe("2027-01-06T08:00:00.000Z");
		expect(w.to.toISOString()).toBe("2027-01-06T20:00:00.000Z");
	});
});

describe("statusOnSave", () => {
	it("calendars without approval are always approved", () => {
		expect(statusOnSave({ requiresApproval: false, canApprove: false })).toBe(
			"approved",
		);
	});
	it("non-approvers' changes go back to pending", () => {
		expect(
			statusOnSave({
				requiresApproval: true,
				canApprove: false,
				previous: "approved",
			}),
		).toBe("pending");
	});
	it("approvers keep the current status; new events are approved", () => {
		expect(statusOnSave({ requiresApproval: true, canApprove: true })).toBe(
			"approved",
		);
		expect(
			statusOnSave({
				requiresApproval: true,
				canApprove: true,
				previous: "pending",
			}),
		).toBe("pending");
	});
	it("pending clears an old decision", () => {
		expect(approvalColumns("pending")).toMatchObject({
			approvedByUserId: null,
			approvalNote: null,
		});
		expect(approvalColumns("approved")).toEqual({ approvalStatus: "approved" });
	});
});
