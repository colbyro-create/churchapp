// Kids check-in stations + label settings (docs/07 § 73). Server-only.
//
// Permissions (docs/04): see / launch stations → checkin.run (or
// attendance.manage); add, change, remove stations and edit labels →
// attendance.manage.

import "server-only";
import { z } from "zod";
import { ForbiddenError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
	DEFAULT_LABEL,
	DEFAULT_STOCK,
	isStock,
	LABEL_KINDS,
	type LabelKind,
	type LabelSettings,
	type LabelStockValue,
} from "./label-rules";

export type StationRow = {
	id: string;
	name: string;
	eventId: string | null;
	eventName: string | null;
	printMode: "airprint" | "off";
	labelStock: LabelStockValue;
	lastUsedAt: Date | null;
};

function toRow(s: {
	id: string;
	name: string;
	checkinEventId: string | null;
	checkinEvent: { name: string } | null;
	printMode: string;
	labelStock: string;
	lastUsedAt: Date | null;
}): StationRow {
	return {
		id: s.id,
		name: s.name,
		eventId: s.checkinEventId,
		eventName: s.checkinEvent?.name ?? null,
		printMode: s.printMode === "off" ? "off" : "airprint",
		labelStock: isStock(s.labelStock) ? s.labelStock : DEFAULT_STOCK,
		lastUsedAt: s.lastUsedAt,
	};
}

const SELECT = {
	id: true,
	name: true,
	checkinEventId: true,
	checkinEvent: { select: { name: true } },
	printMode: true,
	labelStock: true,
	lastUsedAt: true,
} as const;

function canSeeStations(user: AppUser): boolean {
	return can(user, "checkin.run") || can(user, "attendance.manage");
}

export async function listStations(user: AppUser): Promise<StationRow[]> {
	if (!canSeeStations(user))
		throw new ForbiddenError("You can't see check-in stations.");
	const rows = await db.checkinStation.findMany({
		where: { isActive: true },
		orderBy: [{ lastUsedAt: { sort: "desc", nulls: "last" } }, { name: "asc" }],
		select: SELECT,
	});
	return rows.map(toRow);
}

export async function getStationById(
	user: AppUser,
	id: string,
): Promise<StationRow> {
	if (!canSeeStations(user))
		throw new ForbiddenError("You can't see check-in stations.");
	const s = await db.checkinStation.findFirst({
		where: { id, isActive: true },
		select: SELECT,
	});
	if (!s) throw new NotFoundError("That station isn't here.");
	return toRow(s);
}

/** How a station prints; defaults when no station (or a removed one). */
export async function stationPrint(id: string | undefined): Promise<{
	printMode: "airprint" | "off";
	labelStock: LabelStockValue;
	name: string | null;
}> {
	const s = id
		? await db.checkinStation.findFirst({
				where: { id, isActive: true },
				select: SELECT,
			})
		: null;
	if (!s)
		return { printMode: "airprint", labelStock: DEFAULT_STOCK, name: null };
	const r = toRow(s);
	return { printMode: r.printMode, labelStock: r.labelStock, name: r.name };
}

export const stationSchema = z.object({
	id: z.string().max(64).optional(),
	name: z
		.string()
		.transform((s) => s.trim())
		.pipe(
			z
				.string()
				.min(1, "Give the station a name.")
				.max(60, "Keep the name short."),
		),
	checkinEventId: z
		.string()
		.max(64)
		.transform((s) => s || null)
		.nullable(),
	printMode: z.enum(["airprint", "off"]),
	labelStock: z.enum(["brother_62x100", "brother_29x90", "letter"]),
});

export async function _saveStation(
	user: AppUser,
	input: z.input<typeof stationSchema>,
): Promise<{ id: string }> {
	requirePermission(user, "attendance.manage");
	const v = stationSchema.parse(input);
	if (v.checkinEventId) {
		const ok = await db.checkinEvent.count({
			where: { id: v.checkinEventId, archivedAt: null },
		});
		if (!ok) throw new NotFoundError("That event isn't here.");
	}
	const data = {
		name: v.name,
		checkinEventId: v.checkinEventId,
		printMode: v.printMode,
		labelStock: v.labelStock,
	};
	if (v.id) {
		const found = await db.checkinStation.count({
			where: { id: v.id, isActive: true },
		});
		if (!found) throw new NotFoundError("That station isn't here.");
		await db.checkinStation.update({ where: { id: v.id }, data });
		return { id: v.id };
	}
	return db.checkinStation.create({ data, select: { id: true } });
}

export async function _removeStation(user: AppUser, id: string): Promise<void> {
	requirePermission(user, "attendance.manage");
	const r = await db.checkinStation.updateMany({
		where: { id, isActive: true },
		data: { isActive: false },
	});
	if (r.count === 0) throw new NotFoundError("That station isn't here.");
}

/** Opening a station: marks it used; returns where to go. */
export async function _launchStation(
	user: AppUser,
	id: string,
	now = new Date(),
): Promise<{ eventId: string | null }> {
	requirePermission(user, "checkin.run");
	const s = await db.checkinStation.findFirst({
		where: { id, isActive: true },
		select: {
			checkinEventId: true,
			checkinEvent: { select: { archivedAt: true } },
		},
	});
	if (!s) throw new NotFoundError("That station isn't here.");
	await db.checkinStation.update({
		where: { id },
		data: { lastUsedAt: now },
	});
	return {
		eventId:
			s.checkinEventId && s.checkinEvent?.archivedAt === null
				? s.checkinEventId
				: null,
	};
}

// ─── Labels ─────────────────────────────────────────────────────────────────

/** Label settings for printing (no permission: only shapes the tag). */
export async function getLabels(): Promise<Record<LabelKind, LabelSettings>> {
	const rows = await db.checkinLabel.findMany();
	const out = {} as Record<LabelKind, LabelSettings>;
	for (const k of LABEL_KINDS) {
		const r = rows.find((x) => x.kind === k);
		out[k] = r
			? {
					showLastName: r.showLastName,
					showRoom: r.showRoom,
					showEvent: r.showEvent,
					showDate: r.showDate,
					showAllergies: r.showAllergies,
					message: r.message,
				}
			: { ...DEFAULT_LABEL };
	}
	return out;
}

export const labelSchema = z.object({
	kind: z.enum(["child", "parent"]),
	showLastName: z.boolean(),
	showRoom: z.boolean(),
	showEvent: z.boolean(),
	showDate: z.boolean(),
	showAllergies: z.boolean(),
	message: z
		.string()
		.max(60, "Keep the message under 60 characters.")
		.transform((s) => s.trim() || null),
});

export async function _saveLabel(
	user: AppUser,
	input: z.input<typeof labelSchema>,
): Promise<void> {
	requirePermission(user, "attendance.manage");
	const { kind, ...data } = labelSchema.parse(input);
	await db.checkinLabel.upsert({
		where: { kind },
		create: { kind, ...data },
		update: data,
	});
}
