import { describe, expect, it } from "vitest";
import {
	decisionEmail,
	decisionPayload,
	joinState,
	requestAlertEmail,
	requestAlertPayload,
} from "../request-rules";

describe("joinState", () => {
	it("on the roster wins, then a waiting request", () => {
		expect(joinState({ onRoster: true, pending: true })).toBe("on_team");
		expect(joinState({ onRoster: false, pending: true })).toBe("pending");
		expect(joinState({ onRoster: false, pending: false })).toBe("can_ask");
	});
});

const req = {
	personName: "Pat Lee",
	teamName: "Worship",
	positionName: "Vocalist",
	note: "Choir 10 years",
	origin: "https://leaders.heartcitychurch.net",
};

describe("messages", () => {
	it("leader alert names the ask and links to requests", () => {
		const e = requestAlertEmail(req);
		expect(e.subject).toContain("Pat Lee");
		expect(e.text).toContain('"Choir 10 years"');
		expect(e.text).toContain("/services/teams/requests");
		expect(requestAlertPayload(req).url).toBe("/services/teams/requests");
		expect(requestAlertEmail({ ...req, note: null }).text).not.toContain(
			"They wrote",
		);
	});

	it("the person hears yes or a kind no", () => {
		const d = {
			firstName: "Pat",
			teamName: "Worship",
			positionName: "Vocalist",
			approved: true,
			origin: "https://my.heartcitychurch.net",
		};
		expect(decisionEmail(d).subject).toContain("You're on the Worship team");
		expect(decisionPayload(d).url).toBe("/my/serving");
		const no = { ...d, approved: false };
		expect(decisionEmail(no).text).toContain("Thank you for offering");
		expect(decisionPayload(no).url).toBe("/my/serving/join");
	});
});
