import { describe, expect, it } from "vitest";
import type { AppRole } from "./get-current-user";
import { mfaStep } from "./mfa";

const ROLES: AppRole[] = [
	"admin",
	"staff",
	"planner",
	"leader",
	"volunteer",
	"member",
];

describe("mfaStep", () => {
	it("admins and staff must set it up", () => {
		for (const role of ["admin", "staff"] as const) {
			expect(
				mfaStep({ role, currentLevel: "aal1", hasVerifiedFactor: false }),
			).toBe("enroll");
		}
	});

	it("everyone else may skip it", () => {
		for (const role of ["planner", "leader", "volunteer", "member"] as const) {
			expect(
				mfaStep({ role, currentLevel: "aal1", hasVerifiedFactor: false }),
			).toBe("ok");
		}
	});

	it("anyone with an authenticator must enter a code each session", () => {
		for (const role of ROLES) {
			expect(
				mfaStep({ role, currentLevel: "aal1", hasVerifiedFactor: true }),
			).toBe("verify");
		}
	});

	it("a verified session passes for every role", () => {
		for (const role of ROLES) {
			expect(
				mfaStep({ role, currentLevel: "aal2", hasVerifiedFactor: true }),
			).toBe("ok");
		}
	});
});
