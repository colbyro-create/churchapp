// What a registration owes, worked out from its parts (docs/07 § 57).
// Pure: no database. Payments are recorded by hand; nothing here moves money.
//
// - Only confirmed people are charged (waiting people owe nothing yet;
//   cancelled people never do). Each person's price and add-ons were saved
//   when they signed up.
// - Percent discounts come off the subtotal first (all percents together,
//   at most 100%), then amount discounts, then scholarships. The total never
//   goes below zero.
// - Paid = payments − refunds (voided ones don't count). Balance = total − paid.

export type LedgerPerson = {
	status: "confirmed" | "waitlisted" | "cancelled";
	priceCents: number | null;
	addOns: { priceCents: number | null }[];
};

export type LedgerAdjustment = {
	kind: "discount" | "scholarship";
	amountCents: number | null;
	percent: number | null;
};

export type LedgerPayment = {
	kind: "payment" | "refund";
	amountCents: number;
	voided: boolean;
};

export type PayStatus = "free" | "unpaid" | "partial" | "paid" | "overpaid";

export type Ledger = {
	/** Confirmed people's prices + their add-ons. */
	subtotalCents: number;
	discountCents: number;
	scholarshipCents: number;
	totalCents: number;
	paidCents: number;
	/** Negative = the church owes them a refund. */
	balanceCents: number;
	/** What waiting people would add if they get in. */
	pendingCents: number;
	status: PayStatus;
};

export function personCents(p: LedgerPerson): number {
	return (
		(p.priceCents ?? 0) +
		p.addOns.reduce((sum, a) => sum + (a.priceCents ?? 0), 0)
	);
}

export function ledger(
	people: LedgerPerson[],
	adjustments: LedgerAdjustment[] = [],
	payments: LedgerPayment[] = [],
): Ledger {
	let subtotal = 0;
	let pending = 0;
	for (const p of people) {
		if (p.status === "confirmed") subtotal += personCents(p);
		else if (p.status === "waitlisted") pending += personCents(p);
	}
	const percent = Math.min(
		100,
		adjustments
			.filter((a) => a.kind === "discount")
			.reduce((s, a) => s + (a.percent ?? 0), 0),
	);
	let discount = Math.round((subtotal * percent) / 100);
	const amountOff = adjustments
		.filter((a) => a.kind === "discount")
		.reduce((s, a) => s + (a.amountCents ?? 0), 0);
	discount = Math.min(subtotal, discount + amountOff);
	const afterDiscount = subtotal - discount;
	const scholarship = Math.min(
		afterDiscount,
		adjustments
			.filter((a) => a.kind === "scholarship")
			.reduce((s, a) => s + (a.amountCents ?? 0), 0),
	);
	const total = afterDiscount - scholarship;
	const paid = payments
		.filter((p) => !p.voided)
		.reduce(
			(s, p) => s + (p.kind === "refund" ? -p.amountCents : p.amountCents),
			0,
		);
	const balance = total - paid;
	return {
		subtotalCents: subtotal,
		discountCents: discount,
		scholarshipCents: scholarship,
		totalCents: total,
		paidCents: paid,
		balanceCents: balance,
		pendingCents: pending,
		status: payStatus(total, paid),
	};
}

export function payStatus(totalCents: number, paidCents: number): PayStatus {
	if (paidCents > totalCents) return "overpaid";
	if (totalCents === 0) return "free";
	if (paidCents === totalCents) return "paid";
	if (paidCents > 0) return "partial";
	return "unpaid";
}

export const PAY_STATUS_LABEL: Record<PayStatus, string> = {
	free: "Free",
	unpaid: "Unpaid",
	partial: "Partly paid",
	paid: "Paid",
	overpaid: "Refund due",
};

export const METHOD_LABEL = {
	cash: "Cash",
	check: "Check",
	card: "Card",
	online: "Online",
	other: "Other",
} as const;

// ─── Discount codes ────────────────────────────────────────────────────────

export type DiscountRule = {
	code: string | null;
	isActive: boolean;
	expiresAt: Date | null;
	maxUses: number | null;
	/** Registrations already using it. */
	uses: number;
};

/** Codes are matched ignoring case and spaces. */
export function normalizeCode(text: string): string {
	return text.replace(/\s+/g, "").toUpperCase();
}

export type CodeCheck = { ok: true } | { ok: false; error: string };

export function checkCode(d: DiscountRule | undefined, now: Date): CodeCheck {
	if (!d?.code || !d.isActive)
		return { ok: false, error: "That discount code isn't valid." };
	if (d.expiresAt && d.expiresAt <= now)
		return { ok: false, error: "That discount code has expired." };
	if (d.maxUses !== null && d.uses >= d.maxUses)
		return { ok: false, error: "That discount code has been used up." };
	return { ok: true };
}

/** "10% off" / "$25 off". */
export function discountLabel(d: {
	kind: "amount" | "percent";
	amountCents: number | null;
	percent: number | null;
}): string {
	if (d.kind === "percent") return `${d.percent ?? 0}% off`;
	const c = d.amountCents ?? 0;
	return `$${(c / 100).toFixed(c % 100 ? 2 : 0)} off`;
}

/** Add-on spots left (null = no limit). */
export function addOnLeft(
	capacity: number | null,
	taken: number,
): number | null {
	return capacity === null ? null : Math.max(0, capacity - taken);
}
