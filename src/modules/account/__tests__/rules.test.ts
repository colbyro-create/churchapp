import { describe, expect, it } from "vitest";
import { isNativeApp } from "@/lib/native-app";
import { confirmWordOk, deletedEmail, isDeletedEmail } from "../rules";

describe("delete my account rules", () => {
	it("needs the word DELETE, any case", () => {
		expect(confirmWordOk("DELETE")).toBe(true);
		expect(confirmWordOk(" delete ")).toBe(true);
		expect(confirmWordOk("delet")).toBe(false);
		expect(confirmWordOk("")).toBe(false);
		expect(confirmWordOk(null)).toBe(false);
	});

	it("makes a placeholder email that can't be a real address", () => {
		const e = deletedEmail("abc123");
		expect(e).toBe("deleted-abc123@deleted.invalid");
		expect(isDeletedEmail(e)).toBe(true);
		expect(isDeletedEmail("someone@example.com")).toBe(false);
	});
});

describe("isNativeApp", () => {
	it("spots our phone app's marker only", () => {
		expect(
			isNativeApp(
				"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) HeartCityApp/1.0",
			),
		).toBe(true);
		expect(isNativeApp("Mozilla/5.0 (iPhone) Safari/604.1")).toBe(false);
		expect(isNativeApp("NotHeartCityApp/1.0")).toBe(false);
		expect(isNativeApp(null)).toBe(false);
	});
});
