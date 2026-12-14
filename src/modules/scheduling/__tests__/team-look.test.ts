import { describe, expect, it } from "vitest";
import { isTeamIcon, TEAM_ICONS, teamLook } from "../team-look";

describe("teamLook", () => {
	it("uses the saved icon and colour", () => {
		const l = teamLook({ name: "Ushers", icon: "ushers", color: "sun" });
		expect(l.icon).toBe("ushers");
		expect(l.color.key).toBe("sun");
		expect(l.letter).toBe("U");
	});

	it("falls back to the first letter and a steady colour", () => {
		const a = teamLook({ name: "kids ministry", icon: "nope", color: "pink" });
		const b = teamLook({ name: "kids ministry" });
		expect(a.icon).toBeNull();
		expect(a.letter).toBe("K");
		expect(a.color.key).toBe(b.color.key);
	});

	it("has unique icon keys", () => {
		const keys = TEAM_ICONS.map((i) => i.key);
		expect(new Set(keys).size).toBe(keys.length);
		expect(isTeamIcon("kids")).toBe(true);
		expect(isTeamIcon("")).toBe(false);
	});
});
