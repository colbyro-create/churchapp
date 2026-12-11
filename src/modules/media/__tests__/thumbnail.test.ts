import { describe, expect, it, vi } from "vitest";
import { bestThumbnail, bestThumbnails, thumbUrl } from "../thumbnail";

describe("bestThumbnail", () => {
	it("uses the largest size that exists", async () => {
		const head = vi.fn(async (u: string) => u.includes("maxresdefault"));
		expect(await bestThumbnail("AAAAAAAAAA1", "maxresdefault", head)).toBe(
			thumbUrl("AAAAAAAAAA1", "maxresdefault"),
		);
	});

	it("steps down to sddefault, then hqdefault", async () => {
		const sdOnly = async (u: string) => u.includes("sddefault");
		expect(await bestThumbnail("AAAAAAAAAA2", "maxresdefault", sdOnly)).toBe(
			thumbUrl("AAAAAAAAAA2", "sddefault"),
		);
		const none = async () => false;
		expect(await bestThumbnail("AAAAAAAAAA3", "maxresdefault", none)).toBe(
			thumbUrl("AAAAAAAAAA3", "hqdefault"),
		);
	});

	it("never asks for bigger than allowed, and remembers the answer", async () => {
		const head = vi.fn(async (_u: string) => true);
		expect(await bestThumbnail("AAAAAAAAAA4", "sddefault", head)).toBe(
			thumbUrl("AAAAAAAAAA4", "sddefault"),
		);
		await bestThumbnail("AAAAAAAAAA4", "sddefault", head);
		expect(head).toHaveBeenCalledTimes(1);
		expect(head.mock.calls[0][0]).toContain("sddefault");
	});

	it("ignores ids that aren't YouTube ids", async () => {
		expect(await bestThumbnail("../x", "maxresdefault", async () => true)).toBe(
			null,
		);
	});

	it("does many at once", async () => {
		const map = await bestThumbnails(
			["AAAAAAAAAA5", "bad id"],
			"sddefault",
			async () => true,
		);
		expect([...map.keys()]).toEqual(["AAAAAAAAAA5"]);
	});
});
