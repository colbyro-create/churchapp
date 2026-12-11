import { describe, expect, it } from "vitest";
import {
	displayName,
	PRAYER_HOURLY_LIMIT,
	prayerAlertEmail,
	prayerAlertPayload,
	senderLabel,
	tooManyRecent,
} from "../rules";

describe("prayer rules", () => {
	it("labels senders by first name and last initial", () => {
		expect(senderLabel("Mike", "Thompson")).toBe("Mike T.");
		expect(senderLabel("Cher", "")).toBe("Cher");
		expect(senderLabel("  ", "X")).toBe("Someone");
	});

	it("limits requests per hour", () => {
		expect(tooManyRecent(PRAYER_HOURLY_LIMIT - 1)).toBe(false);
		expect(tooManyRecent(PRAYER_HOURLY_LIMIT)).toBe(true);
	});

	it("never puts the request in the email or alert", () => {
		const m = prayerAlertEmail(
			{ from: "Mike T.", wantsContact: true },
			"https://x",
		);
		expect(m.subject).toBe("Prayer request (wants a call): Mike T.");
		expect(m.text).toContain("would like someone to reach out");
		expect(m.text).toContain("https://x/prayer");
		const quiet = prayerAlertEmail(
			{ from: "Mike T.", wantsContact: false },
			"https://x",
		);
		expect(quiet.subject).toBe("Prayer request: Mike T.");
		expect(quiet.text).not.toContain("reach out");
		const p = prayerAlertPayload({ from: "Mike T.", wantsContact: false });
		expect(p).toEqual({
			title: "New prayer request",
			body: "Mike T. sent a request.",
			url: "/prayer",
			tag: "prayer",
		});
	});

	it("prefers the church record's name", () => {
		const user = { firstName: "M", lastName: "", email: "m@x" };
		expect(
			displayName({
				person: { firstName: "Mike", lastName: "Thompson" },
				user,
			}),
		).toBe("Mike Thompson");
		expect(displayName({ person: null, user })).toBe("M");
		expect(
			displayName({
				person: null,
				user: { firstName: "", lastName: "", email: "m@x" },
			}),
		).toBe("m@x");
	});
});
