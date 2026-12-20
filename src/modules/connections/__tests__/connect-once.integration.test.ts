// Connect once (docs/07 § 113): a registration that's connected can't be
// picked again elsewhere, pickers list only free ones, and a registration
// can get a service plan (for serve teams) from its Connections.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ConflictError,
	ForbiddenError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _createEvent } from "@/modules/calendar/actions";
import { _createStandaloneRegistration } from "@/modules/registrations/about-actions";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_connectEventRegistration,
	_disconnectRegistrationEvent,
	_makePlanForRegistration,
} from "../actions";
import {
	connectionsForRegistration,
	plansWithoutRegistration,
	registrationsOnTheirOwn,
} from "../queries";

const base = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "",
	campusId: "seed-campus-main",
};
const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const mike: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-mike",
};
const NOW = new Date("2026-12-13T18:00:00Z");

async function newEvent(name: string, date: string) {
	return (
		await _createEvent(admin, {
			name,
			calendarId: "seed-calendar-church",
			allDay: false,
			startDate: date,
			startTime: "19:00",
			endTime: "23:00",
		})
	).id;
}

async function newReg(name: string, over: Record<string, unknown> = {}) {
	return (
		await _createStandaloneRegistration(admin, {
			name,
			startDate: "2026-12-31",
			endDate: "2026-12-31",
			...over,
		})
	).id;
}

beforeEach(async () => {
	await resetTestDb();
});

afterAll(async () => {
	await disconnectTestDb();
});

describe("a registration connects once", () => {
	it("leaves the picker once used, and can't be moved to another event", async () => {
		const party = await newReg("New Year's Party");
		const other = await newReg("Other Thing");
		let choices = await registrationsOnTheirOwn(admin);
		expect(choices.map((c) => c.id)).toEqual(
			expect.arrayContaining([party, other]),
		);
		expect(choices.find((c) => c.id === party)?.label).toContain(
			"New Year's Party",
		);

		const first = await newEvent("New Year's Party", "2026-12-31");
		await _connectEventRegistration(admin, {
			eventId: first,
			registrationId: party,
		});
		choices = await registrationsOnTheirOwn(admin);
		expect(choices.map((c) => c.id)).not.toContain(party);
		expect(choices.map((c) => c.id)).toContain(other);

		// Picking it again for a second event is refused; it stays put.
		const second = await newEvent("Another Party", "2027-01-02");
		await expect(
			_connectEventRegistration(admin, {
				eventId: second,
				registrationId: party,
			}),
		).rejects.toBeInstanceOf(ConflictError);
		const r = await db.registration.findUniqueOrThrow({ where: { id: party } });
		expect(r.eventId).toBe(first);

		// Disconnected, it's free again.
		await _disconnectRegistrationEvent(admin, { registrationId: party });
		choices = await registrationsOnTheirOwn(admin);
		expect(choices.map((c) => c.id)).toContain(party);
	});
});

describe("a service plan for a registration", () => {
	it("makes a plan on its date, puts it on the calendar and connects it", async () => {
		const party = await newReg("New Year's Party", {
			startDate: "2026-12-31",
			startTime: "19:00",
			endDate: "2026-12-31",
			endTime: "23:30",
			allDay: false,
		});
		const { planId } = await _makePlanForRegistration(admin, {
			registrationId: party,
		});
		const plan = await db.servicePlan.findUniqueOrThrow({
			where: { id: planId },
			select: { title: true, checkinsOn: true, eventId: true },
		});
		expect(plan.title).toBe("New Year's Party");
		expect(plan.checkinsOn).toBe(false);
		const r = await db.registration.findUniqueOrThrow({ where: { id: party } });
		expect(r.eventId).toBe(plan.eventId);
		const c = await connectionsForRegistration(admin, party);
		expect(c?.plan?.id).toBe(planId);

		// Making it again just opens the same plan.
		const again = await _makePlanForRegistration(admin, {
			registrationId: party,
		});
		expect(again.planId).toBe(planId);
	});

	it("needs a date first", async () => {
		const { id } = await _createStandaloneRegistration(admin, {
			name: "Someday",
		});
		await expect(
			_makePlanForRegistration(admin, { registrationId: id }),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("lists plans without a registration to connect to", async () => {
		const party = await newReg("Party");
		const { planId } = await _makePlanForRegistration(admin, {
			registrationId: party,
		});
		const plan = await db.servicePlan.findUniqueOrThrow({
			where: { id: planId },
		});
		const choices = await plansWithoutRegistration(admin, NOW);
		expect(choices.map((c) => c.id)).not.toContain(plan.eventId);
	});

	it("members can't do it", async () => {
		const party = await newReg("Party");
		await expect(
			_makePlanForRegistration(mike, { registrationId: party }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});
