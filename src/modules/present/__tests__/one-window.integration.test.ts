// Present one-window operator against a real database (docs/07 § 128):
// editors change song words and auto-advance from the operator; viewers
// get no editor; adding/moving items needs plan-order rights.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import {
	_addPlanItem,
	_movePlanItem,
} from "@/modules/service-planning/items/actions";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_createSong,
	_linkItemSong,
	_saveItemSlides,
	_saveSongWords,
} from "../actions";
import { getDeck, getOperatorEditor } from "../queries";

const base = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "t@d",
	campusId: "seed-campus-main",
};
const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const leader = (level?: "view" | "edit"): AppUser => ({
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: level ? { present: level } : {},
});
const PLAN = "seed-plan-sunday";

beforeEach(resetTestDb);
afterAll(disconnectTestDb);

describe("operator editor", () => {
	it("only Present editors get the editor; viewers just run", async () => {
		expect(await getOperatorEditor(leader("view"), PLAN)).toBeNull();
		expect(await getOperatorEditor(leader(), PLAN)).toBeNull();
		const ed = await getOperatorEditor(leader("edit"), PLAN);
		expect(ed?.items.length).toBeGreaterThan(0);
		// A Present editor without Services rights can't add/move items.
		expect(ed?.canOrder).toBe(false);
		expect((await getOperatorEditor(admin, PLAN))?.canOrder).toBe(true);
		await expect(
			_saveSongWords(leader("view"), { id: "x", lyrics: "" }),
		).rejects.toThrow(ForbiddenError);
		await expect(
			_addPlanItem(leader("edit"), {
				planId: PLAN,
				itemType: "song",
				title: "New",
			}),
		).rejects.toThrow(ForbiddenError);
		await expect(
			_movePlanItem(leader("edit"), { id: "seed-item-opening", toIndex: 0 }),
		).rejects.toThrow(ForbiddenError);
	});

	it("song words change the slides everywhere the song is used", async () => {
		const { id } = await _createSong(admin, { title: "Doxology" });
		await _linkItemSong(admin, { planItemId: "seed-item-opening", songId: id });
		await _saveSongWords(leader("edit"), {
			id,
			lyrics:
				"[Verse 1]\nPraise God, from whom all blessings flow\n\n[Chorus]\nPraise Him, all creatures here below",
		});
		const deck = await getDeck(admin, PLAN);
		const cue = deck?.cues.find((c) => c.id === "seed-item-opening");
		expect(cue?.slides.map((s) => s.label)).toEqual(["Verse 1", "Chorus"]);
		const song = await db.song.findUniqueOrThrow({ where: { id } });
		expect(song.title).toBe("Doxology");
	});

	it("auto-advance is saved, checked, and kept by leader-app saves", async () => {
		await _saveItemSlides(admin, {
			planItemId: "seed-item-scripture",
			body: "One\n\nTwo",
			advanceSeconds: 8,
		});
		let deck = await getDeck(admin, PLAN);
		expect(
			deck?.cues.find((c) => c.id === "seed-item-scripture")?.advanceSeconds,
		).toBe(8);
		// The leader-app form doesn't send it: the setting stays.
		await _saveItemSlides(admin, {
			planItemId: "seed-item-scripture",
			body: "One\n\nTwo\n\nThree",
		});
		deck = await getDeck(admin, PLAN);
		expect(
			deck?.cues.find((c) => c.id === "seed-item-scripture")?.advanceSeconds,
		).toBe(8);
		await expect(
			_saveItemSlides(admin, {
				planItemId: "seed-item-scripture",
				advanceSeconds: 1,
			}),
		).rejects.toThrow();
		await _saveItemSlides(admin, {
			planItemId: "seed-item-scripture",
			advanceSeconds: null,
		});
		const row = await db.presentItem.findUniqueOrThrow({
			where: { planItemId: "seed-item-scripture" },
		});
		expect(row.advanceSeconds).toBeNull();
	});

	it("a staff member adds an item at the end and can move it", async () => {
		const { id } = await _addPlanItem(admin, {
			planId: PLAN,
			itemType: "scripture",
			title: "Psalm 23:1",
			refScripture: "Psalm 23:1",
		});
		const ed = await getOperatorEditor(admin, PLAN);
		expect(ed?.items.at(-1)?.id).toBe(id);
		await _movePlanItem(admin, { id, toIndex: 0 });
		const again = await getOperatorEditor(admin, PLAN);
		expect(again?.items[0].id).toBe(id);
	});
});
