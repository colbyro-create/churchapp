import { describe, expect, it } from "vitest";
import {
	decisionEmail,
	decisionPayload,
	joinState,
	leadTeamPath,
	requestAlertEmail,
	requestAlertPayload,
	teamJoinState,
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

describe("teamJoinState", () => {
	it("prefers waiting, then can ask, then on the team", () => {
		expect(teamJoinState(["can_ask", "pending"])).toBe("pending");
		expect(teamJoinState(["can_ask", "can_ask"])).toBe("can_ask");
		expect(teamJoinState(["on_team", "can_ask"])).toBe("on_team");
		expect(teamJoinState(["on_team", "on_team"])).toBe("full");
		expect(teamJoinState([])).toBe("can_ask");
	});
});

describe("request alerts to team leaders", () => {
	it("links to the team's Leaders page when given", () => {
		const r = {
			personName: "Jo",
			teamName: "Ushers",
			positionName: "Door",
			note: null,
			origin: "https://x",
			path: leadTeamPath("t1"),
		};
		expect(requestAlertEmail(r).text).toContain(
			"https://x/my/serving/team?team=t1&view=team",
		);
		expect(requestAlertPayload(r).url).toBe(
			"/my/serving/team?team=t1&view=team",
		);
	});
});
