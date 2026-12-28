// docs/07 § 133 against a real database: only Present editors save the
// tracks cue map; viewers read it; the operator deck carries it.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _saveMidi } from "../live";
import { DEFAULT_MIDI } from "../midi";
import { getPresentShowSettings, getQuickDeck } from "../queries";

const base = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "t@d",
	campusId: "seed-campus-main",
};
const leader = (level?: "view" | "edit"): AppUser => ({
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: level ? { present: level } : {},
});
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};

beforeEach(resetTestDb);
afterAll(disconnectTestDb);

describe("tracks link", () => {
	it("starts with the starter cues", async () => {
		const s = await getPresentShowSettings(leader("view"));
		expect(s.midi).toEqual(DEFAULT_MIDI);
	});

	it("only Present editors save; saved cues are cleaned and reach the deck", async () => {
		const data = {
			mode: "slides",
			channel: 3,
			firstNumber: 0,
			songsByProgram: false,
			rules: [
				{ when: { kind: "cc", num: 20 }, action: { do: "next" } },
				{ when: { kind: "note", num: 999 }, action: { do: "next" } },
			],
		};
		await expect(_saveMidi(leader("view"), { data })).rejects.toThrow(
			ForbiddenError,
		);
		await expect(_saveMidi(member, { data })).rejects.toThrow(ForbiddenError);
		const saved = await _saveMidi(leader("edit"), { data });
		expect(saved).toEqual({
			mode: "slides",
			channel: 3,
			firstNumber: 0,
			songsByProgram: false,
			rules: [{ when: { kind: "cc", num: 20 }, action: { do: "next" } }],
		});
		expect((await getPresentShowSettings(leader("view"))).midi).toEqual(saved);
		const deck = await getQuickDeck(leader("view"));
		expect(deck.midi).toEqual(saved);
	});
});
