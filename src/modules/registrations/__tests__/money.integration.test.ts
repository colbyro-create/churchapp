// Registration money against a real database (docs/07 § 57): add-ons,
// discount codes, scholarships and payments recorded by hand, and who may
// do each.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _createEvent } from "@/modules/calendar/actions";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addRegistrants,
	_addSelectionType,
	_cancelRegistrant,
	_createRegistration,
	_signUp,
	_updateRegistration,
} from "../actions";
import {
	_addAddOn,
	_addDiscount,
	_applyDiscount,
	_grantScholarship,
	_recordPayment,
	_removeAdjustment,
	_setPaymentSettings,
	_setRegistrantAddOns,
	_updateAddOn,
	_updateDiscount,
	_voidPayment,
} from "../money-actions";
import {
	getMoneyConfig,
	getPaymentsOverview,
	getSubmissionMoney,
} from "../money-queries";
import { getSignupPage } from "../queries";

const base = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "",
	campusId: "seed-campus-main",
};
const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const mike: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-mike",
};
const pat: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "member",
	personId: "seed-person-pat",
};
const leaderView: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: { registrations: "view" },
};
const leaderEdit: AppUser = {
	...leaderView,
	grants: { registrations: "edit" },
};

let regId: string;
let student: string;
let shirt: string;

async function onlySubmission() {
	return db.registrationSubmission.findFirstOrThrow({
		where: { registrationId: regId },
		orderBy: { number: "desc" },
	});
}

beforeEach(async () => {
	await resetTestDb();
	const e = await _createEvent(admin, {
		name: "Youth Camp",
		calendarId: "seed-calendar-church",
		allDay: false,
		startDate: "2027-06-14",
		startTime: "09:00",
		endTime: "17:00",
	});
	regId = (await _createRegistration(admin, { eventId: e.id })).id;
	await db.registration.update({
		where: { id: regId },
		data: { publishedAt: new Date() },
	});
	await _updateRegistration(admin, {
		id: regId,
		waitlistEnabled: true,
		mode: "person",
		cost: "",
	});
	student = (
		await _addSelectionType(admin, {
			registrationId: regId,
			name: "Student",
			price: "$100",
		})
	).id;
	shirt = (
		await _addAddOn(admin, {
			registrationId: regId,
			name: "T-shirt",
			price: "$15",
			capacity: 2,
		})
	).id;
});

afterAll(async () => {
	await disconnectTestDb();
});

describe("set-up permissions", () => {
	it("add-ons, discounts and payment settings need registration.manage", async () => {
		await expect(
			_addAddOn(leaderEdit, { registrationId: regId, name: "X" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_addDiscount(leaderEdit, {
				registrationId: regId,
				name: "X",
				kind: "amount",
				value: "5",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_setPaymentSettings(mike, { id: regId, scholarshipsEnabled: true }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(getMoneyConfig(leaderEdit, regId)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});

	it("discount values are checked and codes are unique", async () => {
		await expect(
			_addDiscount(admin, {
				registrationId: regId,
				name: "Too much",
				kind: "percent",
				value: "150",
			}),
		).rejects.toBeInstanceOf(ValidationError);
		await _addDiscount(admin, {
			registrationId: regId,
			name: "Early",
			code: "early bird",
			kind: "amount",
			value: "10",
		});
		await expect(
			_addDiscount(admin, {
				registrationId: regId,
				name: "Again",
				code: "EARLYBIRD",
				kind: "amount",
				value: "5",
			}),
		).rejects.toThrow(/already uses that code/);
	});
});

describe("signing up with add-ons and a code", () => {
	it("add-ons are priced per person, limited, and a code comes off", async () => {
		await _addDiscount(admin, {
			registrationId: regId,
			name: "Early bird",
			code: "EARLY",
			kind: "percent",
			value: "10",
			maxUses: 1,
		});
		const res = await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike", "seed-person-sarah"],
			selections: {
				"seed-person-mike": student,
				"seed-person-sarah": student,
			},
			addOns: { "seed-person-mike": [shirt], "seed-person-sarah": [shirt] },
			discountCode: " early ",
		});
		// (100 + 15) × 2 = 230, less 10% = 207.
		expect(res).toMatchObject({ totalCents: 20700, discountCents: 2300 });

		// Both shirts are gone; the code is used up.
		await expect(
			_signUp(pat, {
				registrationId: regId,
				personIds: ["seed-person-pat"],
				selections: { "seed-person-pat": student },
				addOns: { "seed-person-pat": [shirt] },
			}),
		).rejects.toThrow(/T-shirt is sold out/);
		await expect(
			_signUp(pat, {
				registrationId: regId,
				personIds: ["seed-person-pat"],
				selections: { "seed-person-pat": student },
				discountCode: "EARLY",
			}),
		).rejects.toThrow(/used up/);
		// Nothing half-saved from the failed tries.
		expect(
			await db.registrant.count({ where: { personId: "seed-person-pat" } }),
		).toBe(0);

		// Changing a price later doesn't change what Mike's family owes.
		await _updateAddOn(admin, {
			id: shirt,
			name: "T-shirt",
			price: "$20",
			capacity: 2,
		});
		const page = await getSignupPage(mike, regId);
		expect(page?.balances[0]?.ledger.totalCents).toBe(20700);
		expect(page?.money.addOns[0]).toMatchObject({ name: "T-shirt", left: 0 });

		// Cancelling frees the shirt.
		const sarah = await db.registrant.findFirstOrThrow({
			where: { personId: "seed-person-sarah" },
		});
		await _cancelRegistrant(mike, { id: sarah.id });
		const again = await getSignupPage(pat, regId);
		expect(again?.money.addOns[0]?.left).toBe(1);
	});

	it("bad codes and unknown add-ons are refused", async () => {
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
				selections: { "seed-person-mike": student },
				discountCode: "NOPE",
			}),
		).rejects.toThrow(/isn't valid/);
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
				selections: { "seed-person-mike": student },
				addOns: { "seed-person-mike": ["not-an-add-on"] },
			}),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("a help-paying request is kept only when scholarships are on", async () => {
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
			selections: { "seed-person-mike": student },
			scholarshipRequested: true,
			scholarshipNote: "Tight month",
		});
		expect((await onlySubmission()).scholarshipRequested).toBe(false);
		await _setPaymentSettings(admin, {
			id: regId,
			scholarshipsEnabled: true,
			paymentInstructions: "Checks to Heart City Church.",
		});
		await _signUp(pat, {
			registrationId: regId,
			personIds: ["seed-person-pat"],
			selections: { "seed-person-pat": student },
			scholarshipRequested: true,
			scholarshipNote: "Tight month",
		});
		expect(await onlySubmission()).toMatchObject({
			scholarshipRequested: true,
			scholarshipNote: "Tight month",
		});
		const page = await getSignupPage(pat, regId);
		expect(page?.money.paymentInstructions).toBe(
			"Checks to Heart City Church.",
		);
	});
});

describe("recording money by hand", () => {
	it("only registration.payments records payments, discounts and scholarships", async () => {
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
			selections: { "seed-person-mike": student },
		});
		const sub = await onlySubmission();
		for (const who of [mike, leaderView]) {
			await expect(
				_recordPayment(who, {
					submissionId: sub.id,
					method: "cash",
					amount: "10",
					receivedOn: "2027-01-05",
				}),
			).rejects.toBeInstanceOf(ForbiddenError);
			await expect(
				_grantScholarship(who, { submissionId: sub.id, amount: "10" }),
			).rejects.toBeInstanceOf(ForbiddenError);
			await expect(getPaymentsOverview(who, regId)).rejects.toBeInstanceOf(
				ForbiddenError,
			);
			await expect(
				getSubmissionMoney(who, regId, sub.id),
			).rejects.toBeInstanceOf(ForbiddenError);
		}
	});

	it("payments, refunds, voids, discounts and scholarships add up", async () => {
		const staffOnly = await _addDiscount(admin, {
			registrationId: regId,
			name: "Staff kid",
			kind: "amount",
			value: "20",
		});
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
			selections: { "seed-person-mike": student },
			addOns: { "seed-person-mike": [shirt] },
		});
		const sub = await onlySubmission();
		// 115 − 20 discount − 30 scholarship = 65.
		await _applyDiscount(leaderEdit, {
			submissionId: sub.id,
			discountId: staffOnly.id,
		});
		await expect(
			_applyDiscount(leaderEdit, {
				submissionId: sub.id,
				discountId: staffOnly.id,
			}),
		).rejects.toThrow(/already applied/);
		await _grantScholarship(leaderEdit, {
			submissionId: sub.id,
			amount: "30",
			note: "Approved by pastor",
		});
		const first = await _recordPayment(leaderEdit, {
			submissionId: sub.id,
			method: "check",
			amount: "50",
			receivedOn: "2027-01-05",
			reference: "1042",
		});
		await _recordPayment(leaderEdit, {
			submissionId: sub.id,
			method: "cash",
			amount: "40",
			receivedOn: "2027-01-06",
		});
		let m = await getSubmissionMoney(leaderEdit, regId, sub.id);
		expect(m?.ledger).toMatchObject({
			subtotalCents: 11500,
			discountCents: 2000,
			scholarshipCents: 3000,
			totalCents: 6500,
			paidCents: 9000,
			balanceCents: -2500,
			status: "overpaid",
		});
		// Refund the extra; void the check typed in by mistake, retype it.
		await _recordPayment(leaderEdit, {
			submissionId: sub.id,
			kind: "refund",
			method: "cash",
			amount: "25",
			receivedOn: "2027-01-07",
		});
		await _voidPayment(leaderEdit, { id: first.id });
		await _recordPayment(leaderEdit, {
			submissionId: sub.id,
			method: "check",
			amount: "50",
			receivedOn: "2027-01-05",
		});
		m = await getSubmissionMoney(leaderEdit, regId, sub.id);
		expect(m?.ledger).toMatchObject({ balanceCents: 0, status: "paid" });
		expect(m?.payments.filter((p) => p.voided)).toHaveLength(1);

		// Taking the scholarship back puts it on the balance again.
		const sch = m?.adjustments.find((a) => a.kind === "scholarship");
		await _removeAdjustment(leaderEdit, { id: sch?.id ?? "" });
		m = await getSubmissionMoney(leaderEdit, regId, sub.id);
		expect(m?.ledger.balanceCents).toBe(3000);

		const o = await getPaymentsOverview(leaderEdit, regId, {
			filter: "partial",
		});
		expect(o.rows.map((r) => r.number)).toEqual([sub.number]);
		expect(o.totals).toMatchObject({
			expectedCents: 9500,
			collectedCents: 6500,
			outstandingCents: 3000,
		});

		const log = await db.auditLog.findMany({
			where: { entityId: regId, action: { startsWith: "registration." } },
			select: { action: true },
		});
		const actions = log.map((l) => l.action);
		for (const a of [
			"registration.payment_recorded",
			"registration.refund_recorded",
			"registration.payment_voided",
			"registration.discount_applied",
			"registration.scholarship_given",
			"registration.adjustment_removed",
		])
			expect(actions).toContain(a);
	});

	it("editing a discount changes registrations already using it", async () => {
		const d = await _addDiscount(admin, {
			registrationId: regId,
			name: "Family",
			code: "FAM",
			kind: "amount",
			value: "10",
		});
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
			selections: { "seed-person-mike": student },
			discountCode: "fam",
		});
		await _updateDiscount(admin, {
			id: d.id,
			name: "Family",
			code: "FAM",
			kind: "percent",
			value: "50",
		});
		const sub = await onlySubmission();
		const m = await getSubmissionMoney(admin, regId, sub.id);
		expect(m?.ledger.totalCents).toBe(5000);
		expect(m?.adjustments[0]?.byCode).toBe(true);
	});

	it("leaders with edit change someone's add-ons", async () => {
		await _addRegistrants(leaderEdit, {
			registrationId: regId,
			personIds: ["seed-person-pat"],
			selections: { "seed-person-pat": student },
		});
		const row = await db.registrant.findFirstOrThrow({
			where: { personId: "seed-person-pat" },
		});
		await expect(
			_setRegistrantAddOns(leaderView, {
				registrantId: row.id,
				addOnIds: [shirt],
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _setRegistrantAddOns(leaderEdit, {
			registrantId: row.id,
			addOnIds: [shirt],
		});
		expect(
			await db.registrantAddOn.findMany({ where: { registrantId: row.id } }),
		).toMatchObject([{ addOnId: shirt, priceCents: 1500 }]);
		await _setRegistrantAddOns(leaderEdit, {
			registrantId: row.id,
			addOnIds: [],
		});
		expect(
			await db.registrantAddOn.count({ where: { registrantId: row.id } }),
		).toBe(0);
	});
});
