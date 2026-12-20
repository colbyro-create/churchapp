import { describe, expect, it } from "vitest";
import type { RegistrationRow } from "@/modules/registrations/queries";
import type { PublicEvent } from "@/modules/sharing/public";
import { pickFeatured } from "../featured";

const now = new Date("2027-03-01T12:00:00Z");
const day = (n: number) => new Date(now.getTime() + n * 86_400_000);

function ev(p: Partial<PublicEvent> & { id: string }): PublicEvent {
	return {
		name: p.id,
		startsAt: day(1),
		endsAt: null,
		allDay: false,
		location: null,
		description: null,
		updatedAt: now,
		calendarName: "Church",
		color: "#0197B2",
		imageKey: null,
		registrationId: null,
		featured: true,
		seriesId: p.id,
		...p,
	};
}

function reg(p: Partial<RegistrationRow> & { id: string }): RegistrationRow {
	return {
		eventId: null,
		eventName: p.id,
		startsAt: day(5),
		allDay: false,
		color: "#0197B2",
		imageKey: null,
		capacity: null,
		confirmed: 0,
		waitlisted: 0,
		spotsLeft: null,
		window: { open: true },
		draft: false,
		price: null,
		mineCount: 0,
		isPublic: true,
		lastSignupAt: null,
		archivedAt: null,
		featured: true,
		...p,
	};
}

describe("pickFeatured (§ 85)", () => {
	it("uses the registration's picture when the event has none", () => {
		const out = pickFeatured(
			[ev({ id: "a", registrationId: "r1" })],
			[reg({ id: "r1", eventId: "a", featured: false, imageKey: "pic" })],
			now,
		);
		expect(out[0]?.imageKey).toBe("pic");
	});

	it("shows only featured events and registrations", () => {
		const out = pickFeatured(
			[ev({ id: "a" }), ev({ id: "b", featured: false })],
			[reg({ id: "r1" }), reg({ id: "r2", featured: false })],
			now,
		);
		expect(out.map((i) => i.key)).toEqual(["e:a", "r:r1"]);
	});

	it("keeps only the next date of a repeating event", () => {
		const out = pickFeatured(
			[
				ev({ id: "w1", seriesId: "w1", startsAt: day(1) }),
				ev({ id: "w2", seriesId: "w1", startsAt: day(8) }),
			],
			[],
			now,
		);
		expect(out.map((i) => i.key)).toEqual(["e:w1"]);
	});

	it("an event with sign-ups links to the sign-up, shown once", () => {
		const out = pickFeatured(
			[ev({ id: "camp", registrationId: "rc" })],
			[reg({ id: "rc", eventId: "camp", mineCount: 2 })],
			now,
		);
		expect(out).toHaveLength(1);
		expect(out[0].href).toBe("/my/signups/rc");
		expect(out[0].mineCount).toBe(2);
	});

	it("an event shown without its sign-up still picks it up", () => {
		const out = pickFeatured(
			[ev({ id: "camp" })],
			[reg({ id: "rc", eventId: "camp", mineCount: 1 })],
			now,
		);
		expect(out).toHaveLength(1);
		expect(out[0].href).toBe("/my/signups/rc");
		expect(out[0].mineCount).toBe(1);
	});

	it("skips closed, archived and past items", () => {
		const out = pickFeatured(
			[ev({ id: "old", startsAt: day(-3), endsAt: day(-2) })],
			[
				reg({ id: "closed", window: { open: false, reason: "closed" } }),
				reg({ id: "gone", archivedAt: now }),
			],
			now,
		);
		expect(out).toEqual([]);
	});

	it("sorts by date, undated last", () => {
		const out = pickFeatured(
			[ev({ id: "later", startsAt: day(10) })],
			[
				reg({ id: "nodate", startsAt: null }),
				reg({ id: "soon", startsAt: day(2) }),
			],
			now,
		);
		expect(out.map((i) => i.key)).toEqual(["r:soon", "e:later", "r:nodate"]);
	});
});
