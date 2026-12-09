import { describe, expect, it } from "vitest";
import {
	ATTEMPT_RULES,
	clientIpFrom,
	decideAttempt,
	tooManyMessage,
	windowStart,
} from "../rate-limit";

const now = new Date("2026-12-10T12:00:00Z");
const minsAgo = (m: number) => new Date(now.getTime() - m * 60_000);

describe("decideAttempt", () => {
	it("allows below both limits", () => {
		expect(
			decideAttempt(
				"password",
				{ emailCount: 4, ipCount: 29, oldestAt: minsAgo(5) },
				now,
			),
		).toEqual({ allowed: true });
	});

	it("blocks the 6th wrong password for one email, until the oldest leaves the window", () => {
		expect(
			decideAttempt(
				"password",
				{ emailCount: 5, ipCount: 5, oldestAt: minsAgo(4) },
				now,
			),
		).toEqual({ allowed: false, retryAfterMinutes: 11 });
	});

	it("blocks a busy network address even when each email is under its limit", () => {
		const d = decideAttempt(
			"password",
			{ emailCount: 1, ipCount: 30, oldestAt: minsAgo(14.5) },
			now,
		);
		expect(d).toEqual({ allowed: false, retryAfterMinutes: 1 });
	});

	it("limits sign-in emails to 3 an hour per address typed", () => {
		expect(ATTEMPT_RULES.email_send.perEmail).toBe(3);
		const d = decideAttempt(
			"email_send",
			{ emailCount: 3, ipCount: 3, oldestAt: minsAgo(20) },
			now,
		);
		expect(d).toEqual({ allowed: false, retryAfterMinutes: 40 });
	});

	it("never says less than 1 minute or more than the window", () => {
		const late = decideAttempt(
			"password",
			{ emailCount: 5, ipCount: 0, oldestAt: minsAgo(30) },
			now,
		);
		expect(late).toEqual({ allowed: false, retryAfterMinutes: 1 });
		const none = decideAttempt(
			"password",
			{ emailCount: 5, ipCount: 0, oldestAt: null },
			now,
		);
		expect(none).toEqual({ allowed: false, retryAfterMinutes: 15 });
	});
});

describe("helpers", () => {
	it("windowStart looks back the rule's window", () => {
		expect(windowStart("email_send", now)).toEqual(minsAgo(60));
	});
	it("tooManyMessage pluralises", () => {
		expect(tooManyMessage(1)).toContain("1 minute and");
		expect(tooManyMessage(5)).toContain("5 minutes");
	});
	it("clientIpFrom takes the first forwarded address", () => {
		const h = (m: Record<string, string>) => ({
			get: (k: string) => m[k] ?? null,
		});
		expect(clientIpFrom(h({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }))).toBe(
			"1.2.3.4",
		);
		expect(clientIpFrom(h({ "x-real-ip": "5.6.7.8" }))).toBe("5.6.7.8");
		expect(clientIpFrom(h({}))).toBeNull();
	});
});
