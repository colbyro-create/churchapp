import { describe, expect, it } from "vitest";
import { chatPayload, clip, safePath } from "../payload";

describe("notification text", () => {
	it("clips long text to one line", () => {
		expect(clip("a\n\n b", 10)).toBe("a b");
		expect(clip("x".repeat(20), 10)).toBe(`${"x".repeat(9)}…`);
	});
	it("builds a chat notification that opens the chat", () => {
		const p = chatPayload({
			groupId: "g1",
			groupName: "Prayer Partners",
			authorName: "Sam",
			body: "Hi all",
		});
		expect(p).toEqual({
			title: "Prayer Partners",
			body: "Sam: Hi all",
			url: "/my/groups/g1/chat",
			tag: "group-chat-g1",
		});
	});
	it("never links off-site", () => {
		expect(safePath("/my/groups")).toBe("/my/groups");
		expect(safePath("https://evil.example")).toBe("/my");
		expect(safePath("//evil.example")).toBe("/my");
	});
});
