import { describe, expect, it } from "vitest";
import {
	addOnLeft,
	checkCode,
	discountLabel,
	ledger,
	normalizeCode,
	payStatus,
} from "../ledger";

const camper = (priceCents: number | null, addOns: (number | null)[] = []) => ({
	status: "confirmed" as const,
	priceCents,
	addOns: addOns.map((priceCents) => ({ priceCents })),
});

describe("ledger", () => {
	it("charges confirmed people and their add-ons only", () => {
		const l = ledger([
			camper(15000, [2000]),
			camper(15000),
			{ status: "waitlisted", priceCents: 15000, addOns: [] },
			{ status: "cancelled", priceCents: 15000, addOns: [] },
		]);
		expect(l).toMatchObject({
			subtotalCents: 32000,
			totalCents: 32000,
			pendingCents: 15000,
			balanceCents: 32000,
			status: "unpaid",
		});
	});

	it("percent, then amount discounts, then scholarships; never below zero", () => {
		const l = ledger(
			[camper(10000), camper(10000)],
			[
				{ kind: "discount", percent: 10, amountCents: null },
				{ kind: "discount", percent: null, amountCents: 1000 },
				{ kind: "scholarship", percent: null, amountCents: 5000 },
			],
		);
		expect(l).toMatchObject({
			discountCents: 3000,
			scholarshipCents: 5000,
			totalCents: 12000,
		});
		const big = ledger(
			[camper(5000)],
			[
				{ kind: "discount", percent: 80, amountCents: null },
				{ kind: "discount", percent: 50, amountCents: null },
				{ kind: "scholarship", percent: null, amountCents: 9999 },
			],
		);
		expect(big).toMatchObject({
			totalCents: 0,
			discountCents: 5000,
			scholarshipCents: 0,
		});
	});

	it("payments less refunds; voided ones don't count", () => {
		const l = ledger(
			[camper(10000)],
			[],
			[
				{ kind: "payment", amountCents: 6000, voided: false },
				{ kind: "payment", amountCents: 4000, voided: true },
				{ kind: "refund", amountCents: 1000, voided: false },
			],
		);
		expect(l).toMatchObject({
			paidCents: 5000,
			balanceCents: 5000,
			status: "partial",
		});
	});

	it("statuses", () => {
		expect(payStatus(0, 0)).toBe("free");
		expect(payStatus(100, 0)).toBe("unpaid");
		expect(payStatus(100, 40)).toBe("partial");
		expect(payStatus(100, 100)).toBe("paid");
		expect(payStatus(100, 120)).toBe("overpaid");
		expect(payStatus(0, 10)).toBe("overpaid");
	});
});

describe("discount codes", () => {
	const now = new Date("2027-01-01T12:00:00Z");
	const ok = {
		code: "EARLY",
		isActive: true,
		expiresAt: null,
		maxUses: null,
		uses: 0,
	};
	it("checks active, expiry and uses", () => {
		expect(checkCode(ok, now).ok).toBe(true);
		expect(checkCode(undefined, now).ok).toBe(false);
		expect(checkCode({ ...ok, isActive: false }, now).ok).toBe(false);
		expect(checkCode({ ...ok, code: null }, now).ok).toBe(false);
		expect(checkCode({ ...ok, expiresAt: now }, now)).toEqual({
			ok: false,
			error: "That discount code has expired.",
		});
		expect(checkCode({ ...ok, maxUses: 2, uses: 2 }, now).ok).toBe(false);
		expect(checkCode({ ...ok, maxUses: 2, uses: 1 }, now).ok).toBe(true);
	});
	it("normalizes and labels", () => {
		expect(normalizeCode(" early bird ")).toBe("EARLYBIRD");
		expect(
			discountLabel({ kind: "percent", percent: 15, amountCents: null }),
		).toBe("15% off");
		expect(
			discountLabel({ kind: "amount", percent: null, amountCents: 2500 }),
		).toBe("$25 off");
		expect(
			discountLabel({ kind: "amount", percent: null, amountCents: 1050 }),
		).toBe("$10.50 off");
	});
	it("add-on spots", () => {
		expect(addOnLeft(null, 5)).toBeNull();
		expect(addOnLeft(10, 4)).toBe(6);
		expect(addOnLeft(3, 5)).toBe(0);
	});
});
