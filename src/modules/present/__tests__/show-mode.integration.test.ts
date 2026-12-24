// docs/07 § 132 against a real database: only Present editors save
// screens and Show buttons; viewers read them; the operator deck carries
// them.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _saveMacros, _saveScreens } from "../live";
import { DEFAULT_MACROS } from "../macros";
import { getPresentShowSettings, getQuickDeck } from "../queries";
import { DEFAULT_SCREENS_DATA } from "../screens";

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

describe("screens and Show buttons", () => {
	it("starts with the defaults", async () => {
		const s = await getPresentShowSettings(leader("view"));
		expect(s.screens).toEqual(DEFAULT_SCREENS_DATA);
		expect(s.macros).toEqual(DEFAULT_MACROS);
		await expect(getPresentShowSettings(member)).rejects.toThrow(
			ForbiddenError,
		);
	});

	it("only Present editors save, and what's saved is cleaned", async () => {
		const data = {
			screens: [
				{ id: "front", name: "Front", role: "audience" },
				{ id: "pastor", name: "Pastor", role: "stage", layout: "pastor" },
			],
			setups: [
				{ id: "normal", name: "Normal", off: {} },
				{ id: "quiet", name: "Quiet", off: { front: ["words"] } },
			],
		};
		await expect(_saveScreens(leader("view"), { data })).rejects.toThrow(
			ForbiddenError,
		);
		await expect(_saveScreens(member, { data })).rejects.toThrow(
			ForbiddenError,
		);
		await _saveScreens(leader("edit"), { data });
		const macros = [
			{
				id: "quiet",
				name: "Quiet",
				color: "deep",
				actions: [{ do: "setup", setupId: "quiet" }, { do: "nonsense" }],
			},
		];
		await expect(_saveMacros(leader("view"), { macros })).rejects.toThrow(
			ForbiddenError,
		);
		await _saveMacros(leader("edit"), { macros });
		await expect(
			_saveMacros(leader("edit"), { macros: Array(17).fill(macros[0]) }),
		).rejects.toThrow();

		const s = await getPresentShowSettings(leader("view"));
		expect(s.screens.screens.map((x) => x.id)).toEqual(["front", "pastor"]);
		expect(s.screens.setups[1].off).toEqual({ front: ["words"] });
		expect(s.macros).toEqual([
			{
				id: "quiet",
				name: "Quiet",
				color: "deep",
				actions: [{ do: "setup", setupId: "quiet" }],
			},
		]);
		const deck = await getQuickDeck(leader("view"));
		expect(deck.screens.screens).toHaveLength(2);
		expect(deck.macros).toHaveLength(1);

		// No buttons at all is allowed.
		await _saveMacros(leader("edit"), { macros: [] });
		expect((await getPresentShowSettings(leader("view"))).macros).toEqual([]);
	});
});
