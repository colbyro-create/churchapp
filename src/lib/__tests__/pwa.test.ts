import { describe, expect, it } from "vitest";
import { manifestFor, parseIconFile, parseManifestFile } from "../pwa";

describe("pwa", () => {
	it("parses only known icon files", () => {
		expect(parseIconFile("my-192.png")).toEqual({ app: "my", size: 192 });
		expect(parseIconFile("leaders-512.png")).toEqual({
			app: "leaders",
			size: 512,
		});
		expect(parseIconFile("my-100.png")).toBeNull();
		expect(parseIconFile("other-192.png")).toBeNull();
		expect(parseIconFile("../my-192.png")).toBeNull();
	});

	it("parses only known manifests", () => {
		expect(parseManifestFile("my.webmanifest")).toBe("my");
		expect(parseManifestFile("leaders.webmanifest")).toBe("leaders");
		expect(parseManifestFile("x.webmanifest")).toBeNull();
	});

	it("keeps the two apps separate", () => {
		const my = manifestFor("my");
		const leaders = manifestFor("leaders");
		expect(my.id).not.toBe(leaders.id);
		expect(my.start_url).toBe("/my");
		expect(my.scope).toBe("/my");
		expect(leaders.start_url).toBe("/");
		expect(my.icons.every((i) => i.src.startsWith("/icons/my-"))).toBe(true);
		expect(
			leaders.icons.every((i) => i.src.startsWith("/icons/leaders-")),
		).toBe(true);
		for (const m of [my, leaders]) {
			expect(m.icons.some((i) => i.sizes === "512x512")).toBe(true);
			expect(m.icons.some((i) => i.purpose === "maskable")).toBe(true);
		}
	});
});
