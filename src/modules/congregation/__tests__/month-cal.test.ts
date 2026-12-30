import { describe, expect, it } from "vitest";
import { type CalEvent, planMonth } from "../month-cal";

const tz = "America/Chicago";
const ev = (
	key: string,
	startsAt: string,
	extra: Partial<CalEvent> = {},
): CalEvent => ({
	key,
	name: key,
	color: "#0197B2",
	href: `/my/events/${key}`,
	signup: false,
	startsAt: new Date(startsAt),
	endsAt: null,
	allDay: false,
	...extra,
});

describe("planMonth (§ 161)", () => {
	it("lays January 2027 out Sunday-first with every timed event by name", () => {
		const weeks = planMonth(
			2027,
			1,
			[
				ev("Bible Study", "2027-01-07T02:00:00Z"), // Wed 6 Jan, 8pm
				ev("Breakfast", "2027-01-16T15:00:00Z"),
				ev("Brunch", "2027-01-16T15:30:00Z"),
			],
			tz,
		);
		// Jan 1 2027 is a Friday.
		expect(weeks[0].days[5]).toMatchObject({
			ymd: "2027-01-01",
			inMonth: true,
		});
		expect(weeks[0].days[0].inMonth).toBe(false);
		const wed = weeks[1].days[3];
		expect(wed.ymd).toBe("2027-01-06");
		expect(wed.chips).toEqual([
			expect.objectContaining({ name: "Bible Study", time: "8pm" }),
		]);
		// Nothing is hidden: both Saturday events show, earliest first.
		expect(weeks[2].days[6].chips.map((c) => c.name)).toEqual([
			"Breakfast",
			"Brunch",
		]);
	});

	it("multi-day events become bars across the week, continuing into the next", () => {
		const weeks = planMonth(
			2027,
			1,
			[
				ev("Fast", "2027-01-08T06:00:00Z", {
					allDay: true,
					endsAt: new Date("2027-01-12T06:00:00Z"),
				}),
			],
			tz,
		);
		expect(weeks[1].bars).toEqual([
			expect.objectContaining({
				name: "Fast",
				col: 5,
				span: 2,
				intoAfter: true,
			}),
		]);
		expect(weeks[2].bars[0]).toMatchObject({ col: 0, fromBefore: true });
		expect(weeks[1].lanes).toBe(1);
		expect(weeks[1].days.every((d) => d.chips.length === 0)).toBe(true);
	});
});
