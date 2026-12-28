import { describe, expect, it } from "vitest";
import { freshCode } from "../checkin-rules";
import {
	asCheckinStyle,
	cleanSticker,
	stickerCsv,
	stickerOpen,
	stickerRange,
	stickerUrl,
} from "../sticker-rules";

describe("sticker rules (docs/07 § 138)", () => {
	it("reads sticker numbers from scans and typing", () => {
		expect(cleanSticker("4827")).toBe("4827");
		expect(cleanSticker(" 48-27 ")).toBe("4827");
		expect(cleanSticker(4827)).toBe("4827");
		expect(cleanSticker("0999")).toBeNull();
		expect(cleanSticker("482")).toBeNull();
		expect(cleanSticker("48270")).toBeNull();
		expect(cleanSticker(null)).toBeNull();
	});

	it("defaults to printer labels", () => {
		expect(asCheckinStyle("stickers")).toBe("stickers");
		expect(asCheckinStyle("printer")).toBe("printer");
		expect(asCheckinStyle("anything")).toBe("printer");
	});

	it("opens 90 minutes before and closes 90 minutes after the start", () => {
		const start = new Date("2027-01-03T15:00:00Z");
		const at = (min: number) => new Date(start.getTime() + min * 60_000);
		expect(stickerOpen(start, at(-91))).toBe(false);
		expect(stickerOpen(start, at(-90))).toBe(true);
		expect(stickerOpen(start, at(0))).toBe(true);
		expect(stickerOpen(start, at(90))).toBe(true);
		expect(stickerOpen(start, at(91))).toBe(false);
	});

	it("points QR codes at the members app", () => {
		expect(stickerUrl("https://leaders.heartcitychurch.net", "4827")).toBe(
			"https://my.heartcitychurch.net/k/4827",
		);
		expect(stickerUrl("http://localhost:3000/", "1000")).toBe(
			"http://localhost:3000/k/1000",
		);
	});

	it("makes ranges and a vendor list", () => {
		expect(stickerRange(1000, 3)).toEqual(["1000", "1001", "1002"]);
		expect(stickerRange(9998, 5)).toEqual(["9998", "9999"]);
		expect(stickerRange(5, 2)).toEqual(["1000", "1001"]);
		expect(stickerCsv("https://x.test", ["1000"])).toBe(
			"number,qr_link\r\n1000,https://x.test/k/1000\r\n",
		);
	});

	it("never gives a printed family code that looks like a sticker", () => {
		let i = 0;
		// First tries are all digits ("3333"), then letters.
		const seq = [0.84, 0.84, 0.84, 0.84, 0, 0, 0, 0];
		const c = freshCode(new Set(), () => seq[i++ % seq.length] as number);
		expect(c).not.toMatch(/^\d+$/);
	});
});
