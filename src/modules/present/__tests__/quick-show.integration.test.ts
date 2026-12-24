// The always-there quick show against a real database (docs/07 § 129):
// viewers can open it; only Present editors rename it; it carries the
// media library but no plan items.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _setQuickTitle } from "../live";
import { getQuickDeck, getQuickTitle } from "../queries";
import { QUICK_SHOW_ID, QUICK_TITLE_DEFAULT } from "../quick";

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

describe("quick show", () => {
	it("opens for viewers with no plan items and the media library", async () => {
		const deck = await getQuickDeck(leader("view"));
		expect(deck.planId).toBe(QUICK_SHOW_ID);
		expect(deck.title).toBe(QUICK_TITLE_DEFAULT);
		expect(deck.cues).toEqual([]);
		expect(deck.library.length).toBeGreaterThan(0);
		await expect(getQuickDeck(member)).rejects.toThrow(ForbiddenError);
		await expect(getQuickDeck(leader())).rejects.toThrow(ForbiddenError);
	});

	it("editors rename it; blank goes back to the default", async () => {
		await expect(
			_setQuickTitle(leader("view"), { title: "Nope" }),
		).rejects.toThrow(ForbiddenError);
		await _setQuickTitle(leader("edit"), { title: "  Youth night  " });
		expect(await getQuickTitle(leader("view"))).toBe("Youth night");
		expect((await getQuickDeck(leader("view"))).title).toBe("Youth night");
		await expect(
			_setQuickTitle(leader("edit"), { title: "x".repeat(61) }),
		).rejects.toThrow();
		await _setQuickTitle(leader("edit"), { title: "" });
		expect(await getQuickTitle(leader("view"))).toBe(QUICK_TITLE_DEFAULT);
	});
});
