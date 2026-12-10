import { describe, expect, it } from "vitest";
import {
	requestEmail,
	requestLine,
	requestPayload,
	welcomeEmail,
	welcomePayload,
	whereText,
} from "../automation-rules";

const w = {
	groupId: "g1",
	groupName: "Tuesday Small Group",
	message: "Bring a Bible.",
	scheduleText: "Every Tuesday, 7–8 PM",
	locationType: "physical" as const,
	location: "The Lees' home",
	address: "12 Oak St",
	virtualUrl: null,
	origin: "https://my.example.org",
};

describe("welcome", () => {
	it("says when, where and what the leaders wrote", () => {
		const m = welcomeEmail(w);
		expect(m.subject).toBe("Welcome to Tuesday Small Group");
		expect(m.text).toContain("Bring a Bible.");
		expect(m.text).toContain("When: Every Tuesday, 7–8 PM");
		expect(m.text).toContain("Where: The Lees' home, 12 Oak St");
		expect(m.text).toContain("https://my.example.org/my/groups/g1");
	});
	it("tells parents when a child joins", () => {
		const m = welcomeEmail({ ...w, childName: "Ellie" });
		expect(m.subject).toBe("Ellie joined Tuesday Small Group");
		expect(welcomePayload({ ...w, childName: "Ellie" }).body).toMatch(
			/^Ellie is now in the group\./,
		);
	});
	it("online groups show the link", () => {
		expect(
			whereText({
				...w,
				locationType: "virtual",
				virtualUrl: "https://z.example",
			}),
		).toBe("Online: https://z.example");
		expect(whereText({ ...w, location: null, address: " " })).toBeNull();
	});
	it("notification opens the group", () => {
		expect(welcomePayload(w)).toMatchObject({
			title: "Tuesday Small Group",
			url: "/my/groups/g1",
		});
	});
});

describe("request alert", () => {
	const base = { requester: "Sam Lee", otherAdults: [], childCount: 0 };
	it("names grown-ups and only counts children", () => {
		expect(requestLine({ ...base, includesSelf: true })).toBe(
			"Sam Lee asked to join",
		);
		expect(
			requestLine({
				...base,
				includesSelf: true,
				otherAdults: ["Ann Lee"],
				childCount: 2,
				groupName: "Youth",
			}),
		).toBe("Sam Lee asked to join Youth with Ann Lee and 2 children");
		expect(requestLine({ ...base, includesSelf: false, childCount: 1 })).toBe(
			"Sam Lee asked for 1 child to join",
		);
	});
	it("links leaders to the group to approve", () => {
		const line = requestLine({
			...base,
			includesSelf: true,
			groupName: "Youth",
		});
		expect(
			requestEmail({
				groupId: "g1",
				groupName: "Youth",
				line,
				origin: "https://x",
			}).text,
		).toContain("https://x/my/groups/g1");
		expect(
			requestPayload({
				groupId: "g1",
				groupName: "Youth",
				line: "Sam asked to join",
			}),
		).toMatchObject({
			url: "/my/groups/g1",
			body: "Sam asked to join. Tap to approve or turn down.",
		});
	});
});
