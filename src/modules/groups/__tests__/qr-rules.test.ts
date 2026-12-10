import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import { groupJoinUrl, qrPath, wrapWords } from "../qr-rules";

describe("QR join address", () => {
	it("opens the group in the members app", () => {
		expect(groupJoinUrl("https://my.heartcitychurch.net", "g1")).toBe(
			"https://my.heartcitychurch.net/my/groups/g1?ref=qr",
		);
	});
	it("points the leader app's address at the members app", () => {
		expect(groupJoinUrl("https://leaders.heartcitychurch.net/", "g1")).toBe(
			"https://my.heartcitychurch.net/my/groups/g1?ref=qr",
		);
		expect(groupJoinUrl("https://churchapp.vercel.app", "g 1")).toBe(
			"https://churchapp.vercel.app/my/groups/g%201?ref=qr",
		);
	});
});

describe("drawing the code", () => {
	it("draws one rectangle run per row of dark modules", () => {
		expect(qrPath(3, "110001111")).toBe("M0 0h2v1h-2zM2 1h1v1h-1zM0 2h3v1h-3z");
	});
	it("covers every dark module of a real code", () => {
		const { modules } = QRCode.create(
			"https://x.example/my/groups/abc?ref=qr",
			{
				errorCorrectionLevel: "M",
			},
		);
		const bits = Array.from(modules.data, (b) => (b ? "1" : "0")).join("");
		const total = [...qrPath(modules.size, bits).matchAll(/h(\d+)v/g)].reduce(
			(n, m) => n + Number(m[1]),
			0,
		);
		expect(total).toBe(bits.split("").filter((b) => b === "1").length);
	});
});

describe("poster title", () => {
	it("wraps long names and trims past three lines", () => {
		expect(wrapWords("Tuesday Night Young Adults", 14)).toEqual([
			"Tuesday Night",
			"Young Adults",
		]);
		expect(wrapWords("a b c d e f", 1, 3)).toEqual(["a", "b", "c…"]);
	});
});
