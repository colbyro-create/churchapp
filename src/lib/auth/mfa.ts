// Two-step verification rules (docs/07 § 3.2). Pure — unit-tested.
//
// Required for admin + staff. Anyone else may turn it on; once someone has a
// verified authenticator, every session of theirs must pass it too.

import type { AppRole } from "./get-current-user";

export const MFA_REQUIRED_ROLES: ReadonlySet<AppRole> = new Set([
	"admin",
	"staff",
]);

export const TWO_STEP_PATH = "/account/two-step";

export type MfaStep = "ok" | "verify" | "enroll";

/**
 * @param currentLevel Supabase session assurance level (aal2 = code entered)
 * @param hasVerifiedFactor true when Supabase's nextLevel is aal2
 */
export function mfaStep(input: {
	role: AppRole;
	currentLevel: "aal1" | "aal2" | null;
	hasVerifiedFactor: boolean;
}): MfaStep {
	if (input.currentLevel === "aal2") return "ok";
	if (input.hasVerifiedFactor) return "verify";
	if (MFA_REQUIRED_ROLES.has(input.role)) return "enroll";
	return "ok";
}
