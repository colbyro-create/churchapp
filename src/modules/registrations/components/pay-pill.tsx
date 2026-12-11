// Payment status pill and dollar formatting for the leader money screens
// (docs/07 § 57). Status is always written out, never colour alone.

import { PAY_STATUS_LABEL, type PayStatus } from "../ledger";

const PILL: Record<PayStatus, string> = {
	free: "bg-muted text-muted-foreground",
	unpaid: "bg-hc-coral/20 text-foreground",
	partial: "bg-hc-sun/40 text-foreground",
	paid: "bg-hc-teal/15 text-hc-teal-dark dark:text-hc-teal",
	overpaid: "bg-hc-coral/30 text-foreground",
};

export function PayPill({ status }: { status: PayStatus }) {
	return (
		<span
			className={`whitespace-nowrap rounded-full px-2.5 py-0.5 font-semibold text-xs ${PILL[status]}`}
		>
			{PAY_STATUS_LABEL[status]}
		</span>
	);
}

/** $1,234.50 (always two decimals; − for negatives). */
export function usd(cents: number): string {
	return `${cents < 0 ? "−" : ""}$${(Math.abs(cents) / 100).toLocaleString(
		"en-US",
		{ minimumFractionDigits: 2, maximumFractionDigits: 2 },
	)}`;
}
