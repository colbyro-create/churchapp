import { describe, expect, it } from "vitest";
import {
	attachHref,
	messageEmailText,
	messageStatus,
	percent,
	planMessageRecipients,
	sendTimeProblem,
} from "../rules";

const now = new Date("2026-12-20T15:00:00Z");
const adult = new Date("1980-05-01");
const kid = new Date("2015-05-01");

describe("planMessageRecipients", () => {
	const base = { userId: null, email: null, emailOptOutAt: null };
	it("leaves children out and lists each person once", () => {
		const r = planMessageRecipients(
			[
				{ ...base, personId: "a", birthdate: adult, userId: "u1" },
				{ ...base, personId: "a", birthdate: adult, userId: "u1" },
				{ ...base, personId: "k", birthdate: kid, userId: "u2" },
				{ ...base, personId: "b", birthdate: null },
			],
			now,
			false,
		);
		expect(r.recipients.map((x) => x.personId)).toEqual(["a", "b"]);
		expect(r.skippedChildren).toBe(1);
		expect(r.withApp).toBe(1);
		expect(r.withEmail).toBe(0);
	});
	it("one email per address, none when emails are off or not asked for", () => {
		const people = [
			{ ...base, personId: "a", birthdate: adult, email: "Fam@x.org" },
			{ ...base, personId: "b", birthdate: adult, email: "fam@x.org " },
			{
				...base,
				personId: "c",
				birthdate: adult,
				email: "c@x.org",
				emailOptOutAt: now,
			},
			{ ...base, personId: "d", birthdate: adult, email: "nope" },
		];
		const r = planMessageRecipients(people, now, true);
		expect(r.recipients.map((x) => x.email)).toEqual([
			"fam@x.org",
			null,
			null,
			null,
		]);
		expect(r.withEmail).toBe(1);
		expect(planMessageRecipients(people, now, false).withEmail).toBe(0);
	});
});

describe("sendTimeProblem", () => {
	it("allows a few minutes' grace and up to 60 days", () => {
		expect(sendTimeProblem(new Date(now.getTime() - 60_000), now)).toBeNull();
		expect(sendTimeProblem(new Date(now.getTime() - 10 * 60_000), now)).toMatch(
			/passed/,
		);
		expect(
			sendTimeProblem(new Date(now.getTime() + 61 * 86_400_000), now),
		).toMatch(/60 days/);
		expect(sendTimeProblem(new Date("nope"), now)).toMatch(/Pick/);
	});
});

describe("messageStatus + percent", () => {
	it("reads the dates", () => {
		const none = { sentAt: null, finishedAt: null, canceledAt: null };
		expect(messageStatus(none)).toBe("scheduled");
		expect(messageStatus({ ...none, sentAt: now })).toBe("sending");
		expect(messageStatus({ ...none, sentAt: now, finishedAt: now })).toBe(
			"sent",
		);
		expect(messageStatus({ ...none, canceledAt: now })).toBe("canceled");
		expect(percent(1, 3)).toBe(33);
		expect(percent(0, 0)).toBe(0);
	});
});

describe("attachHref", () => {
	it("opens each kind in the members app", () => {
		expect(attachHref("none", "x")).toBeNull();
		expect(attachHref("page", "p1", "baptism")).toBe("/my/news/baptism");
		expect(attachHref("event", "e1")).toBe("/my/events/e1");
		expect(attachHref("registration", "r1")).toBe("/my/signups/r1");
		expect(attachHref("sermon", "abcDEF12345")).toBe("/my/media/abcDEF12345");
	});
});

describe("messageEmailText", () => {
	it("has the message, the link and the stop line", () => {
		const t = messageEmailText({
			body: "See you Sunday",
			link: "https://x/m/1",
			button: "Open in the app",
			stopLink: "https://x/email-settings/t",
		});
		expect(t).toContain("See you Sunday");
		expect(t).toContain("Open in the app: https://x/m/1");
		expect(t).toContain("https://x/email-settings/t");
	});
});
