// Present is back in the leader app as the Production section (docs/07 §§ 131, 162).
import { describe, expect, it } from "vitest";
import type { AppUser } from "@/lib/auth/get-current-user";
import { PRESENT_IN_LEADER_APP } from "@/lib/features";
import { allowedModules, leaderSections } from "../module-access";
import { SECTIONS } from "../nav-config";

const user = (role: AppUser["role"], grants?: AppUser["grants"]): AppUser => ({
	id: "u",
	clerkId: null,
	role,
	firstName: "A",
	lastName: "B",
	email: "a@test.local",
	campusId: "campus-main",
	personId: "p",
	grants,
});

describe("Production section", () => {
	it("is on and called Production, opening /production", () => {
		expect(PRESENT_IN_LEADER_APP).toBe(true);
		const s = SECTIONS.find((x) => x.key === "present");
		expect(s?.label).toBe("Production");
		expect(s?.href).toBe("/production");
		expect(s?.match).toContain("/slides");
	});
	it("shows for admins and Production viewers, not plain leaders", () => {
		expect(leaderSections(user("admin"))).toContain("present");
		expect(allowedModules(user("leader", { present: "view" })).present).toBe(
			true,
		);
		expect(allowedModules(user("leader")).present).toBe(false);
	});
});
