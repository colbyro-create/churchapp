import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ENV = {
	STORAGE_ENDPOINT: "https://abc.storage.supabase.co/storage/v1/s3",
	STORAGE_REGION: "us-east-1",
	STORAGE_ACCESS_KEY_ID: "test-key",
	STORAGE_SECRET_ACCESS_KEY: "test-secret",
	STORAGE_PRIVATE_BUCKET: "people-photos",
};

afterEach(() => {
	vi.unstubAllEnvs();
});

describe("storage config", () => {
	it("is off unless every setting is present", async () => {
		const { storageConfig } = await import("../s3");
		expect(storageConfig({ ...ENV, STORAGE_SECRET_ACCESS_KEY: "" })).toBeNull();
		expect(storageConfig(ENV)?.bucket).toBe("people-photos");
	});
});

describe("signed links (computed locally, no network)", () => {
	it("download links expire", async () => {
		for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
		const { signDownload } = await import("../s3");
		const url = new URL(await signDownload("people/p1/abc.jpg"));
		expect(url.searchParams.get("X-Amz-Expires")).toBe("600");
	});
});
