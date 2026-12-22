import { describe, expect, it } from "vitest";
import {
	describeTrigger,
	familyContact,
	sameTrigger,
	type TriggerRow,
	triggerMatches,
} from "../trigger-rules";

const row = (p: Partial<TriggerRow>): TriggerRow => ({
	id: "t",
	workflowId: "w",
	kind: "new_profile",
	tagId: null,
	groupId: null,
	ministryId: null,
	...p,
});

describe("triggerMatches", () => {
	it("needs the same kind", () => {
		expect(
			triggerMatches(row({ kind: "new_profile" }), {
				kind: "group_joined",
				groupId: "g",
				personIds: ["p"],
			}),
		).toBe(false);
	});
	it("matches a tag only when it's that tag", () => {
		const t = row({ kind: "tag_added", tagId: "a" });
		expect(
			triggerMatches(t, { kind: "tag_added", tagId: "a", personIds: [] }),
		).toBe(true);
		expect(
			triggerMatches(t, { kind: "tag_added", tagId: "b", personIds: [] }),
		).toBe(false);
	});
	it("an empty group or team means any", () => {
		const any = row({ kind: "group_joined" });
		const one = row({ kind: "group_joined", groupId: "g1" });
		const e = { kind: "group_joined" as const, groupId: "g2", personIds: [] };
		expect(triggerMatches(any, e)).toBe(true);
		expect(triggerMatches(one, e)).toBe(false);
		const team = row({ kind: "team_joined", ministryId: "m1" });
		expect(
			triggerMatches(team, {
				kind: "team_joined",
				ministryId: "m1",
				personIds: [],
			}),
		).toBe(true);
	});
	it("first check-in and new profile always match their kind", () => {
		expect(
			triggerMatches(row({ kind: "first_checkin" }), {
				kind: "first_checkin",
				childIds: ["c"],
				householdId: "h",
			}),
		).toBe(true);
	});
});

describe("familyContact", () => {
	const fam = [
		{ personId: "kid", role: "child" as const, isMinor: true },
		{ personId: "mom", role: "spouse" as const, isMinor: false },
		{ personId: "dad", role: "head" as const, isMinor: false },
	];
	it("prefers the household's main grown-up", () => {
		expect(familyContact(fam, "mom")).toBe("mom");
	});
	it("falls back to the head, then spouse", () => {
		expect(familyContact(fam, null)).toBe("dad");
		expect(familyContact(fam.slice(0, 2), null)).toBe("mom");
	});
	it("never picks a child, even as the main person", () => {
		expect(familyContact(fam, "kid")).toBe("dad");
		expect(
			familyContact(
				[{ personId: "teen", role: "adult", isMinor: true }],
				"teen",
			),
		).toBeNull();
	});
});

describe("describeTrigger / sameTrigger", () => {
	it("reads in plain words", () => {
		expect(describeTrigger({ kind: "tag_added" }, { tag: "Baptism" })).toBe(
			"Someone gets the tag “Baptism”",
		);
		expect(describeTrigger({ kind: "group_joined" }, {})).toBe(
			"Someone joins any group",
		);
		expect(describeTrigger({ kind: "team_joined" }, { team: "Ushers" })).toBe(
			"Someone joins the serve team “Ushers”",
		);
	});
	it("spots a repeat", () => {
		expect(
			sameTrigger(row({ kind: "group_joined" }), row({ kind: "group_joined" })),
		).toBe(true);
		expect(
			sameTrigger(
				row({ kind: "group_joined" }),
				row({ kind: "group_joined", groupId: "g" }),
			),
		).toBe(false);
	});
});
