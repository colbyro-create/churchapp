// Duplicate finder and merge preview (docs/07 § 46). people.merge only.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { displayName } from "@/modules/people/display";
import { type DupPair, findDuplicatePairs, pairKey } from "./duplicates";
import { defaultChoices, differingFields, type MergeRecord } from "./plan";

const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export type DupSide = {
	id: string;
	name: string;
	email: string | null;
	phone: string | null;
	birthdate: string | null;
	status: string | null;
	hasAccount: boolean;
	isChild: boolean;
	createdAt: Date;
};

export type DupRow = DupPair & { a: DupSide; b: DupSide };

/** Suggested pairs, most likely first (at most 100). Optionally for one person. */
export async function listDuplicatePairs(
	user: AppUser,
	{ personId, today = new Date() }: { personId?: string; today?: Date } = {},
): Promise<DupRow[]> {
	requirePermission(user, "people.merge");
	const [people, dismissals] = await Promise.all([
		db.person.findMany({
			where: { deletedAt: null },
			select: {
				id: true,
				firstName: true,
				nickname: true,
				lastName: true,
				email: true,
				phone: true,
				birthdate: true,
				userId: true,
				createdAt: true,
				membershipStatus: { select: { name: true } },
			},
		}),
		db.personDuplicateDismissal.findMany({
			select: { personAId: true, personBId: true },
		}),
	]);
	const dismissed = new Set(
		dismissals.map((d) => pairKey(d.personAId, d.personBId)),
	);
	let pairs = findDuplicatePairs(
		people.map((p) => ({ ...p, birthdate: ymd(p.birthdate) })),
		dismissed,
	);
	if (personId)
		pairs = pairs.filter((p) => p.aId === personId || p.bId === personId);
	const byId = new Map(people.map((p) => [p.id, p]));
	const side = (id: string): DupSide => {
		const p = byId.get(id);
		if (!p) throw new Error("missing person");
		return {
			id,
			name: displayName(p),
			email: p.email,
			phone: p.phone,
			birthdate: ymd(p.birthdate),
			status: p.membershipStatus?.name ?? null,
			hasAccount: !!p.userId,
			isChild: isProtectedMinor(p.birthdate, today),
			createdAt: p.createdAt,
		};
	};
	return pairs
		.slice(0, 100)
		.map((p) => ({ ...p, a: side(p.aId), b: side(p.bId) }));
}

const previewSelect = {
	id: true,
	userId: true,
	createdAt: true,
	deletedAt: true,
	firstName: true,
	middleName: true,
	nickname: true,
	lastName: true,
	email: true,
	phone: true,
	birthdate: true,
	gender: true,
	maritalStatus: true,
	anniversary: true,
	joinDate: true,
	membershipStatusId: true,
	addressLine1: true,
	addressLine2: true,
	city: true,
	state: true,
	postalCode: true,
	photoR2Key: true,
	household: { select: { name: true } },
	membershipStatus: { select: { name: true } },
	user: { select: { email: true } },
	_count: {
		select: {
			groupMemberships: true,
			registrations: true,
			notes: true,
			tags: true,
			servicePlanAssignments: true,
		},
	},
} as const;

async function loadSide(id: string) {
	return db.person.findFirst({
		where: { id, deletedAt: null },
		select: previewSelect,
	});
}

export type MergeSide = NonNullable<Awaited<ReturnType<typeof loadSide>>> & {
	name: string;
};

export type MergePreview = {
	keep: MergeSide;
	other: MergeSide;
	differing: ReturnType<typeof differingFields>;
	defaults: ReturnType<typeof defaultChoices>;
	/** Both have a sign-in account: can't be merged. */
	blocked: boolean;
};

export async function getMergePreview(
	user: AppUser,
	keepId: string,
	otherId: string,
): Promise<MergePreview | null> {
	requirePermission(user, "people.merge");
	if (!keepId || !otherId || keepId === otherId) return null;
	const [keep, other] = await Promise.all([
		loadSide(keepId),
		loadSide(otherId),
	]);
	if (!keep || !other) return null;
	return {
		keep: { ...keep, name: displayName(keep) },
		other: { ...other, name: displayName(other) },
		differing: differingFields(keep as MergeRecord, other as MergeRecord),
		defaults: defaultChoices(keep as MergeRecord, other as MergeRecord),
		blocked: !!keep.userId && !!other.userId,
	};
}

/** Where a merged record's old address should go. */
export async function mergedInto(personId: string): Promise<string | null> {
	let id: string | null = personId;
	for (let i = 0; i < 5 && id; i++) {
		const p: { deletedAt: Date | null; mergedIntoId: string | null } | null =
			await db.person.findUnique({
				where: { id },
				select: { deletedAt: true, mergedIntoId: true },
			});
		if (!p?.deletedAt) return i === 0 ? null : id;
		id = p.mergedIntoId;
	}
	return null;
}
