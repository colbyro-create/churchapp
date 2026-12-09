// Planning Center CSV import (docs/07 step 5). Admins and staff only
// (`people.import`). The browser reads the file and sends clean records;
// the server re-validates them, takes a fresh snapshot of the database,
// plans with the same pure planner the preview used, and writes one batch
// per call inside a transaction. Medical notes are never imported (they'll
// get their own, stricter table with Check-Ins).

"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { type ActionResult, toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { MAX_IMPORT_ROWS } from "./limits";
import {
	type ImportSummary,
	planImport,
	type RecordPlan,
	type Snapshot,
} from "./plan";
import { type ImportRecord, importRecordSchema } from "./records";

const BATCH_MAX = 250;

const previewSchema = z.object({
	records: z.array(importRecordSchema).max(MAX_IMPORT_ROWS),
	skipInactive: z.boolean(),
});
const batchSchema = z.object({
	records: z.array(importRecordSchema).min(1).max(BATCH_MAX),
	skipInactive: z.boolean(),
});

export type ImportPreview = {
	summary: ImportSummary;
	skipped: Array<{ row: number; name: string; reason: string }>;
	updates: Array<{ row: number; name: string }>;
};

async function loadSnapshot(
	tx: Prisma.TransactionClient | typeof db,
): Promise<Snapshot> {
	const [people, households, statuses] = await Promise.all([
		tx.person.findMany({
			where: { deletedAt: null },
			select: {
				id: true,
				pcoId: true,
				email: true,
				firstName: true,
				nickname: true,
				lastName: true,
				householdId: true,
			},
		}),
		tx.household.findMany({
			where: { deletedAt: null, pcoId: { not: null } },
			select: { id: true, pcoId: true },
		}),
		tx.membershipStatus.findMany({
			where: { isActive: true },
			select: { id: true, name: true },
		}),
	]);
	return { people, households, statuses };
}

const fullName = (r: ImportRecord) => `${r.firstName} ${r.lastName}`;

export async function _previewImport(
	user: AppUser,
	input: unknown,
	{ today }: { today?: Date } = {},
): Promise<ImportPreview> {
	requirePermission(user, "people.import");
	const parsed = previewSchema.parse(input);
	const { plans, summary } = planImport(
		parsed.records,
		await loadSnapshot(db),
		{
			skipInactive: parsed.skipInactive,
			today,
		},
	);
	return {
		summary,
		skipped: plans
			.filter((p) => p.kind === "skip")
			.slice(0, 200)
			.map((p) => ({
				row: p.record.row,
				name: fullName(p.record),
				reason: p.kind === "skip" ? p.reason : "",
			})),
		updates: plans
			.filter((p) => p.kind === "update")
			.slice(0, 200)
			.map((p) => ({ row: p.record.row, name: fullName(p.record) })),
	};
}

/** Only the values present in the file — blanks never erase what we have. */
function personFields(r: ImportRecord) {
	const date = (v: string | null) =>
		v ? new Date(`${v}T00:00:00Z`) : undefined;
	const val = <T>(v: T | null) => (v === null ? undefined : v);
	return {
		firstName: r.firstName,
		lastName: r.lastName,
		nickname: val(r.nickname),
		middleName: val(r.middleName),
		email: val(r.email),
		phone: val(r.phone),
		birthdate: date(r.birthdate),
		anniversary: date(r.anniversary),
		gender: val(r.gender),
		maritalStatus: val(r.maritalStatus),
		addressLine1: val(r.addressLine1),
		addressLine2: val(r.addressLine2),
		city: val(r.city),
		state: val(r.state),
		postalCode: val(r.postalCode),
	};
}

export async function _runImportBatch(
	user: AppUser,
	input: unknown,
	{ today }: { today?: Date } = {},
): Promise<{ created: number; updated: number; skipped: number }> {
	requirePermission(user, "people.import");
	const parsed = batchSchema.parse(input);

	return db.$transaction(
		async (tx) => {
			const snapshot = await loadSnapshot(tx);
			const { plans } = planImport(parsed.records, snapshot, {
				skipInactive: parsed.skipInactive,
				today,
			});
			const campus =
				(await tx.campus.findFirst({
					where: { isDefault: true },
					select: { id: true },
				})) ??
				(await tx.campus.findFirstOrThrow({
					where: { isActive: true },
					select: { id: true },
				}));
			const takenPco = new Set(
				snapshot.people.map((p) => p.pcoId).filter(Boolean),
			);
			const newHouseholds = new Map<string, string>();
			let created = 0;
			let updated = 0;
			let skipped = 0;

			for (const plan of plans as RecordPlan[]) {
				if (plan.kind === "skip") {
					skipped++;
					continue;
				}
				const r = plan.record;
				let personId: string;
				if (plan.kind === "create") {
					const row = await tx.person.create({
						data: {
							...personFields(r),
							campusId: campus.id,
							membershipStatusId: plan.statusId,
							pcoId: r.pcoId && !takenPco.has(r.pcoId) ? r.pcoId : null,
						},
						select: { id: true },
					});
					if (r.pcoId) takenPco.add(r.pcoId);
					personId = row.id;
					created++;
				} else {
					personId = plan.personId as string;
					const existing = snapshot.people.find((p) => p.id === personId);
					await tx.person.update({
						where: { id: personId },
						data: {
							...personFields(r),
							...(plan.statusId ? { membershipStatusId: plan.statusId } : {}),
							...(r.pcoId && !existing?.pcoId && !takenPco.has(r.pcoId)
								? { pcoId: r.pcoId }
								: {}),
						},
					});
					if (r.pcoId) takenPco.add(r.pcoId);
					updated++;
				}

				const h = plan.household;
				if (h.kind === "new" || h.kind === "existing") {
					let householdId: string;
					if (h.kind === "existing") {
						householdId = h.householdId;
					} else {
						const known = newHouseholds.get(h.key);
						if (known) {
							householdId = known;
						} else {
							const row = await tx.household.create({
								data: { name: h.name, campusId: campus.id, pcoId: h.key },
								select: { id: true },
							});
							newHouseholds.set(h.key, row.id);
							householdId = row.id;
						}
					}
					await tx.householdMember.upsert({
						where: { householdId_personId: { householdId, personId } },
						update: {},
						create: { householdId, personId, role: h.role },
					});
					await tx.person.update({
						where: { id: personId },
						data: { householdId },
					});
					if (h.role === "head") {
						await tx.household.update({
							where: { id: householdId },
							data: { primaryPersonId: personId },
						});
					}
				}
			}

			await audit(
				{
					actorUserId: user.id,
					action: "people.imported",
					entityType: "Person",
					entityId: "import",
					metadata: { created, updated, skipped, rows: parsed.records.length },
				},
				tx,
			);
			return { created, updated, skipped };
		},
		{ timeout: 120_000, maxWait: 10_000 },
	);
}

// ─── Called from the import screen ──────────────────────────────────────────

export async function previewImportAction(
	input: unknown,
): Promise<ActionResult<ImportPreview>> {
	try {
		return {
			ok: true,
			data: await _previewImport(await getCurrentUser(), input),
		};
	} catch (err) {
		return toActionError(err);
	}
}

export async function runImportBatchAction(
	input: unknown,
): Promise<
	ActionResult<{ created: number; updated: number; skipped: number }>
> {
	try {
		const result = await _runImportBatch(await getCurrentUser(), input);
		revalidatePath("/people");
		return { ok: true, data: result };
	} catch (err) {
		return toActionError(err);
	}
}
