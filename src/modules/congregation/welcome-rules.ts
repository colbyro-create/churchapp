// First-time welcome in the members app (docs/07 § 104): pure, unit-tested.

export type WelcomeStep = "you" | "family" | "alerts";
export const WELCOME_STEPS: WelcomeStep[] = ["you", "family", "alerts"];

export function parseStep(raw: string | undefined): WelcomeStep {
	return WELCOME_STEPS.includes(raw as WelcomeStep)
		? (raw as WelcomeStep)
		: "you";
}

export function nextStep(step: WelcomeStep): WelcomeStep | null {
	return WELCOME_STEPS[WELCOME_STEPS.indexOf(step) + 1] ?? null;
}

/** Which steps already look done, from what's on file. */
export function stepsDone(p: {
	phone: string | null;
	birthdate: Date | null;
	familySize: number;
	alertsOn: boolean;
}): Record<WelcomeStep, boolean> {
	return {
		you: Boolean(p.phone && p.birthdate),
		family: p.familySize > 1,
		alerts: p.alertsOn,
	};
}
