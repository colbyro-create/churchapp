import { describe, expect, it } from "vitest";
import {
	canSeeResource,
	checkResourceFile,
	downloadName,
	formatBytes,
	isKeyForGroup,
	MAX_RESOURCE_BYTES,
	resourceKey,
} from "../resources-rules";

describe("checkResourceFile", () => {
	it("allows common church files and types them by extension", () => {
		expect(checkResourceFile("Study Guide.PDF", 1000)).toEqual({
			ok: true,
			ext: "pdf",
			contentType: "application/pdf",
		});
		expect(checkResourceFile("notes.docx", 5).ok).toBe(true);
	});
	it("refuses scripts, pages, empty and too-big files", () => {
		for (const name of ["run.exe", "page.html", "x.svg", "x.js", "noext"]) {
			expect(checkResourceFile(name, 10).ok).toBe(false);
		}
		expect(checkResourceFile("a.pdf", 0).ok).toBe(false);
		expect(checkResourceFile("a.pdf", MAX_RESOURCE_BYTES + 1).ok).toBe(false);
		expect(checkResourceFile("a.pdf", MAX_RESOURCE_BYTES).ok).toBe(true);
	});
});

describe("keys", () => {
	it("only accepts keys made for that group", () => {
		const key = resourceKey("g1", "abc-123", "pdf");
		expect(isKeyForGroup(key, "g1")).toBe(true);
		expect(isKeyForGroup(key, "g2")).toBe(false);
		expect(isKeyForGroup("group-resources/g1/../g2/x.pdf", "g1")).toBe(false);
		expect(isKeyForGroup("people/x.jpg", "g1")).toBe(false);
	});
});

describe("display helpers", () => {
	it("cleans download names", () => {
		expect(downloadName('a"b\\c/d\n.pdf')).toBe("abcd.pdf");
		expect(downloadName("   ")).toBe("file");
	});
	it("formats sizes", () => {
		expect(formatBytes(500)).toBe("500 B");
		expect(formatBytes(2048)).toBe("2 KB");
		expect(formatBytes(3 * 1024 * 1024)).toBe("3 MB");
	});
	it("leaders-only resources need lead access", () => {
		expect(canSeeResource("leaders", { see: true, lead: false })).toBe(false);
		expect(canSeeResource("members", { see: true, lead: false })).toBe(true);
		expect(canSeeResource("members", { see: false, lead: false })).toBe(false);
	});
});
