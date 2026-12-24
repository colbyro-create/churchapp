import { describe, expect, it } from "vitest";
import {
	displayName,
	groupLocal,
	isLocalId,
	localId,
	localKind,
} from "../local-folder";

describe("this-computer media (docs/07 § 130)", () => {
	it("knows pictures and videos, skips the rest", () => {
		expect(localKind("Opener.MP4")).toBe("video");
		expect(localKind("loop.mov")).toBe("video");
		expect(localKind("Slide.JPEG")).toBe("image");
		expect(localKind("notes.pdf")).toBeNull();
		expect(localKind(".DS_Store")).toBeNull();
		expect(localKind("noext")).toBeNull();
	});
	it("names and ids", () => {
		expect(displayName("Easter Opener.mp4")).toBe("Easter Opener");
		expect(localId("Videos/a.mp4")).toBe("local:Videos/a.mp4");
		expect(isLocalId("local:a.mp4")).toBe(true);
		expect(isLocalId("cuid123")).toBe(false);
	});
	it("groups by sub-folder, root first, numbers in order", () => {
		const g = groupLocal("Present", [
			{ path: "Easter/10 Outro.mp4", folder: "Easter", name: "10 Outro.mp4" },
			{ path: "Easter/2 Intro.mp4", folder: "Easter", name: "2 Intro.mp4" },
			{ path: "Welcome.png", folder: "", name: "Welcome.png" },
			{ path: "Christmas/a.mov", folder: "Christmas", name: "a.mov" },
			{ path: "readme.txt", folder: "", name: "readme.txt" },
		]);
		expect(g.map((x) => x.name)).toEqual(["Present", "Christmas", "Easter"]);
		expect(g[2].entries.map((e) => e.name)).toEqual([
			"2 Intro.mp4",
			"10 Outro.mp4",
		]);
		expect(g[0].entries).toHaveLength(1);
	});
});
