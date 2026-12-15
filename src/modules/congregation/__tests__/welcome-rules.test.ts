import { describe, expect, it } from "vitest";
import { nextStep, parseStep, stepsDone } from "../welcome-rules";

describe("welcome rules", () => {
	it("parses steps safely", () => {
		expect(parseStep("family")).toBe("family");
		expect(parseStep("nope")).toBe("you");
		expect(parseStep(undefined)).toBe("you");
	});
	it("walks the steps in order", () => {
		expect(nextStep("you")).toBe("family");
		expect(nextStep("family")).toBe("alerts");
		expect(nextStep("alerts")).toBeNull();
	});
	it("marks steps done from what's on file", () => {
		expect(
			stepsDone({
				phone: "1",
				birthdate: new Date(),
				familySize: 1,
				alertsOn: false,
			}),
		).toEqual({ you: true, family: false, alerts: false });
		expect(
			stepsDone({
				phone: null,
				birthdate: new Date(),
				familySize: 3,
				alertsOn: true,
			}),
		).toEqual({ you: false, family: true, alerts: true });
	});
});
