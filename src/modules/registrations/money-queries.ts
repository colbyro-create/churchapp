// Registration money reads (docs/07 § 57).
// - What people pick at sign-up (add-ons, whether codes exist, scholarship
//   box, how to pay): anyone who can see the sign-up page.
// - A family's own balance: their own sign-up page.
// - Payments tab, a registration's payments and scholarship requests:
//   registration.payments.
// - Add-on and discount set-up: registration.manage.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import {
	addOnLeft,
	discountLabel,
	type Ledger,
	ledger,
	type PayStatus,
	personCents,
} from "./ledger";

const personName = (p: {
	firstName: string;
	nickname: string | null;
	lastName: string;
}) => `${p.nickname || p.firstName} ${p.lastName}`;

const HOLDING = ["confirmed", "waitlisted"] as const;

async function addOnTaken(
	registrationId: string,
): Promise<Map<string, number>> {
	const rows = await db.registrantAddOn.groupBy({
		by: ["addOnId"],
		where: {
			addOn: { registrationId },
			registrant: { status: { in: [...HOLDING] } },
		},
		_count: { _all: true },
	});
	return new Map(rows.map((r) => [r.addOnId, r._count._all]));
}

export type AddOnOption = {
	id: string;
	name: string;
	description: string | null;
	priceCents: number | null;
	/** Null = no limit. */
	left: number | null;
};

export type SignupMoney = {
	addOns: AddOnOption[];
	/** Show the "discount code" box. */
	hasCodes: boolean;
	scholarshipsEnabled: boolean;
	scholarshipInfo: string | null;
	paymentInstructions: string | null;
};

export async function signupMoney(
	registrationId: string,
	now = new Date(),
): Promise<SignupMoney> {
	const [r, addOns, taken, codes] = await Promise.all([
		db.registration.findUniqueOrThrow({
			where: { id: registrationId },
			select: {
				scholarshipsEnabled: true,
				scholarshipInfo: true,
				paymentInstructions: true,
			},
		}),
		db.registrationAddOn.findMany({
			where: { registrationId, isActive: true },
			orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		}),
		addOnTaken(registrationId),
		db.registrationDiscount.count({
			where: {
				registrationId,
				isActive: true,
				code: { not: null },
				OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
			},
		}),
	]);
	return {
		addOns: addOns.map((a) => ({
			id: a.id,
			name: a.name,
			description: a.description,
			priceCents: a.priceCents,
			left: addOnLeft(a.capacity, taken.get(a.id) ?? 0),
		})),
		hasCodes: codes > 0,
		...r,
	};
}

export const ledgerSelect = {
	id: true,
	registrants: {
		select: {
			status: true,
			priceCents: true,
			addOns: { select: { priceCents: true } },
		},
	},
	adjustments: {
		where: { removedAt: null },
		select: { kind: true, amountCents: true, percent: true },
	},
	payments: {
		select: { kind: true, amountCents: true, voidedAt: true },
	},
} as const;

type LedgerRow = {
	registrants: {
		status: "confirmed" | "waitlisted" | "cancelled";
		priceCents: number | null;
		addOns: { priceCents: number | null }[];
	}[];
	adjustments: {
		kind: "discount" | "scholarship";
		amountCents: number | null;
		percent: number | null;
	}[];
	payments: {
		kind: "payment" | "refund";
		amountCents: number;
		voidedAt: Date | null;
	}[];
};

export function ledgerOf(s: LedgerRow): Ledger {
	return ledger(
		s.registrants,
		s.adjustments,
		s.payments.map((p) => ({ ...p, voided: p.voidedAt !== null })),
	);
}

export type MyBalance = { number: number; ledger: Ledger };

/** The money side of a family's own sign-ups (their sign-up page). */
export async function myBalances(
	registrationId: string,
	personIds: string[],
): Promise<MyBalance[]> {
	if (!personIds.length) return [];
	const subs = await db.registrationSubmission.findMany({
		where: {
			registrationId,
			registrants: {
				some: { personId: { in: personIds }, status: { in: [...HOLDING] } },
			},
		},
		orderBy: { createdAt: "asc" },
		select: { number: true, ...ledgerSelect },
	});
	return subs.map((s) => ({ number: s.number, ledger: ledgerOf(s) }));
}

// ─── Payments tab ──────────────────────────────────────────────────────────

export type PaymentsFilter = PayStatus | "all" | "help";

export type PaymentRow = {
	submissionId: string;
	number: number;
	contact: string;
	people: number;
	ledger: Ledger;
	scholarshipRequested: boolean;
	createdAt: Date;
};

export type PaymentsOverview = {
	rows: PaymentRow[];
	totals: {
		expectedCents: number;
		collectedCents: number;
		outstandingCents: number;
		discountCents: number;
		scholarshipCents: number;
		helpRequests: number;
	};
	counts: Record<PaymentsFilter, number>;
};

export async function getPaymentsOverview(
	user: AppUser,
	registrationId: string,
	opts: { filter?: PaymentsFilter; q?: string } = {},
	now = new Date(),
): Promise<PaymentsOverview> {
	requirePermission(user, "registration.payments");
	const seeMinors = can(user, "people.read_minors");
	const subs = await db.registrationSubmission.findMany({
		where: { registrationId, registration: { deletedAt: null } },
		orderBy: { number: "asc" },
		select: {
			...ledgerSelect,
			number: true,
			createdAt: true,
			scholarshipRequested: true,
			contactPerson: {
				select: {
					firstName: true,
					nickname: true,
					lastName: true,
					birthdate: true,
				},
			},
		},
	});
	const all: PaymentRow[] = subs
		// A sign-up whose everyone cancelled and nothing was paid isn't money.
		.filter(
			(s) =>
				s.registrants.some((r) => r.status !== "cancelled") ||
				s.payments.some((p) => !p.voidedAt),
		)
		.map((s) => {
			const c = s.contactPerson;
			return {
				submissionId: s.id,
				number: s.number,
				contact: !c
					? "—"
					: isProtectedMinor(c.birthdate, now) && !seeMinors
						? "Child (hidden)"
						: personName(c),
				people: s.registrants.filter((r) => r.status !== "cancelled").length,
				ledger: ledgerOf(s),
				scholarshipRequested: s.scholarshipRequested,
				createdAt: s.createdAt,
			};
		});
	const counts: Record<PaymentsFilter, number> = {
		all: all.length,
		help: 0,
		free: 0,
		unpaid: 0,
		partial: 0,
		paid: 0,
		overpaid: 0,
	};
	const totals = {
		expectedCents: 0,
		collectedCents: 0,
		outstandingCents: 0,
		discountCents: 0,
		scholarshipCents: 0,
		helpRequests: 0,
	};
	for (const r of all) {
		counts[r.ledger.status]++;
		if (r.scholarshipRequested) {
			counts.help++;
			totals.helpRequests++;
		}
		totals.expectedCents += r.ledger.totalCents;
		totals.collectedCents += r.ledger.paidCents;
		totals.outstandingCents += Math.max(0, r.ledger.balanceCents);
		totals.discountCents += r.ledger.discountCents;
		totals.scholarshipCents += r.ledger.scholarshipCents;
	}
	const filter = opts.filter ?? "all";
	const q = opts.q?.trim().toLowerCase().replace(/^#/, "") ?? "";
	const rows = all.filter(
		(r) =>
			(filter === "all" ||
				(filter === "help"
					? r.scholarshipRequested
					: r.ledger.status === filter)) &&
			(!q ||
				String(r.number).includes(q) ||
				r.contact.toLowerCase().includes(q)),
	);
	return { rows, totals, counts };
}

// ─── One registration's money ──────────────────────────────────────────────

export type SubmissionMoney = {
	ledger: Ledger;
	/** One line per person (with their add-ons), cancelled ones marked. */
	lines: {
		registrantId: string;
		name: string;
		status: "confirmed" | "waitlisted" | "cancelled";
		selection: string;
		priceCents: number | null;
		addOns: { id: string; name: string; priceCents: number | null }[];
		totalCents: number;
	}[];
	adjustments: {
		id: string;
		kind: "discount" | "scholarship";
		label: string;
		detail: string;
		note: string | null;
		byCode: boolean;
		createdAt: Date;
	}[];
	payments: {
		id: string;
		kind: "payment" | "refund";
		method: "cash" | "check" | "card" | "online" | "other";
		amountCents: number;
		receivedOn: Date;
		reference: string | null;
		note: string | null;
		recordedBy: string | null;
		voided: boolean;
	}[];
	/** Discounts a leader can apply (not already on it). */
	discounts: { id: string; label: string }[];
	/** Add-ons a leader can tick for someone. */
	addOnChoices: { id: string; name: string; priceCents: number | null }[];
	scholarship: { requested: boolean; note: string | null };
};

export async function getSubmissionMoney(
	user: AppUser,
	registrationId: string,
	submissionId: string,
	now = new Date(),
): Promise<SubmissionMoney | null> {
	requirePermission(user, "registration.payments");
	const seeMinors = can(user, "people.read_minors");
	const s = await db.registrationSubmission.findFirst({
		where: {
			id: submissionId,
			registrationId,
			registration: { deletedAt: null },
		},
		select: {
			scholarshipRequested: true,
			scholarshipNote: true,
			registrants: {
				orderBy: { createdAt: "asc" },
				select: {
					id: true,
					status: true,
					priceCents: true,
					selectionType: { select: { name: true } },
					person: {
						select: {
							firstName: true,
							nickname: true,
							lastName: true,
							birthdate: true,
						},
					},
					addOns: {
						select: {
							priceCents: true,
							addOn: { select: { id: true, name: true } },
						},
					},
				},
			},
			adjustments: {
				where: { removedAt: null },
				orderBy: { createdAt: "asc" },
			},
			payments: {
				orderBy: [{ receivedOn: "asc" }, { createdAt: "asc" }],
				include: {
					recordedBy: {
						select: {
							email: true,
							person: {
								select: { firstName: true, nickname: true, lastName: true },
							},
						},
					},
				},
			},
		},
	});
	if (!s) return null;
	const [discounts, addOns] = await Promise.all([
		db.registrationDiscount.findMany({
			where: { registrationId, isActive: true },
			orderBy: { createdAt: "asc" },
		}),
		db.registrationAddOn.findMany({
			where: { registrationId, isActive: true },
			orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
			select: { id: true, name: true, priceCents: true },
		}),
	]);
	const used = new Set(s.adjustments.map((a) => a.discountId));
	return {
		ledger: ledger(
			s.registrants,
			s.adjustments,
			s.payments.map((p) => ({ ...p, voided: p.voidedAt !== null })),
		),
		lines: s.registrants.map((r) => ({
			registrantId: r.id,
			name:
				isProtectedMinor(r.person.birthdate, now) && !seeMinors
					? "Child (hidden)"
					: personName(r.person),
			status: r.status,
			selection: r.selectionType?.name ?? "Standard",
			priceCents: r.priceCents,
			addOns: r.addOns.map((a) => ({
				id: a.addOn.id,
				name: a.addOn.name,
				priceCents: a.priceCents,
			})),
			totalCents: personCents(r),
		})),
		adjustments: s.adjustments.map((a) => ({
			id: a.id,
			kind: a.kind,
			label: a.label,
			detail:
				a.percent !== null
					? `${a.percent}% off`
					: discountLabel({
							kind: "amount",
							amountCents: a.amountCents,
							percent: null,
						}),
			note: a.note,
			byCode: a.kind === "discount" && a.createdByUserId === null,
			createdAt: a.createdAt,
		})),
		payments: s.payments.map((p) => ({
			id: p.id,
			kind: p.kind,
			method: p.method,
			amountCents: p.amountCents,
			receivedOn: p.receivedOn,
			reference: p.reference,
			note: p.note,
			recordedBy: p.recordedBy
				? p.recordedBy.person
					? personName(p.recordedBy.person)
					: p.recordedBy.email
				: null,
			voided: p.voidedAt !== null,
		})),
		discounts: discounts
			.filter((d) => !used.has(d.id))
			.map((d) => ({ id: d.id, label: `${d.name} (${discountLabel(d)})` })),
		addOnChoices: addOns,
		scholarship: {
			requested: s.scholarshipRequested,
			note: s.scholarshipNote,
		},
	};
}

// ─── Configuration ─────────────────────────────────────────────────────────

export async function getMoneyConfig(user: AppUser, registrationId: string) {
	requirePermission(user, "registration.manage");
	const [addOns, taken, discounts] = await Promise.all([
		db.registrationAddOn.findMany({
			where: { registrationId, isActive: true },
			orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		}),
		addOnTaken(registrationId),
		db.registrationDiscount.findMany({
			where: { registrationId, isActive: true },
			orderBy: { createdAt: "asc" },
			include: {
				_count: { select: { adjustments: { where: { removedAt: null } } } },
			},
		}),
	]);
	return {
		addOns: addOns.map((a) => ({ ...a, taken: taken.get(a.id) ?? 0 })),
		discounts: discounts.map((d) => ({
			...d,
			uses: d._count.adjustments,
			label: discountLabel(d),
		})),
	};
}
