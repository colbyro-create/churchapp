// Production → Lighting (docs/07 §§ 162–163): saving the church's lights,
// looks and spots.
//   present.view — open the console and run the lights.
//   present.edit — set up lights and save looks.
// Lights, looks and spots share one JSON value on present_settings; each
// save replaces only its own part, so the setup page and the console don't
// undo each other.

import "server-only";
import type { Prisma } from "@prisma/client";
import { audit } from "@/lib/audit/log";
import { ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
	cleanLook,
	cleanSpot,
	fixturesInputSchema,
	type LightingSettings,
	looksInputSchema,
	normalizeLighting,
	patchProblems,
	spotsInputSchema,
} from "./lighting";

export async function getLighting(user: AppUser): Promise<LightingSettings> {
	requirePermission(user, "present.view");
	const s = await db.presentSettings.findUnique({
		where: { id: "main" },
		select: { lighting: true },
	});
	return normalizeLighting(s?.lighting ?? null);
}

async function write(next: LightingSettings) {
	const json = next as unknown as Prisma.InputJsonValue;
	await db.presentSettings.upsert({
		where: { id: "main" },
		create: { id: "main", lighting: json },
		update: { lighting: json },
	});
}

async function current(): Promise<LightingSettings> {
	const s = await db.presentSettings.findUnique({
		where: { id: "main" },
		select: { lighting: true },
	});
	return normalizeLighting(s?.lighting ?? null);
}

/** Replace the list of lights. Looks keep their levels for lights still there. */
export async function _saveLightFixtures(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = fixturesInputSchema.parse(input);
	const ids = new Set<string>();
	for (const f of v.fixtures) {
		if (ids.has(f.id)) throw new ValidationError("Two lights share an id.");
		ids.add(f.id);
	}
	const problems = patchProblems(v.fixtures);
	if (problems.length) throw new ValidationError(problems[0]);
	const now = await current();
	const next: LightingSettings = {
		fixtures: v.fixtures,
		looks: now.looks.map((l) => cleanLook(l, ids)),
		spots: now.spots.map((sp) => cleanSpot(sp, ids)),
	};
	await write(next);
	await audit({
		actorUserId: user.id,
		action: "lighting.fixtures_saved",
		entityType: "present_settings",
		entityId: "main",
		metadata: { lights: next.fixtures.length },
	});
	return next;
}

/** Replace the saved looks (order = button order on the console). */
export async function _saveLightLooks(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = looksInputSchema.parse(input);
	const now = await current();
	const ids = new Set(now.fixtures.map((f) => f.id));
	const seen = new Set<string>();
	const looks = v.looks.filter((l) => {
		if (seen.has(l.id)) return false;
		seen.add(l.id);
		return true;
	});
	const next: LightingSettings = {
		fixtures: now.fixtures,
		looks: looks.map((l) => cleanLook(l, ids)),
		spots: now.spots,
	};
	await write(next);
	return next;
}

/** Replace the saved spots for moving lights (docs/07 § 163). */
export async function _saveLightSpots(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = spotsInputSchema.parse(input);
	const now = await current();
	const ids = new Set(now.fixtures.map((f) => f.id));
	const seen = new Set<string>();
	const spots = v.spots.filter((sp) => {
		if (seen.has(sp.id)) return false;
		seen.add(sp.id);
		return true;
	});
	const next: LightingSettings = {
		fixtures: now.fixtures,
		looks: now.looks,
		spots: spots.map((sp) => cleanSpot(sp, ids)),
	};
	await write(next);
	return next;
}

/** A plan's order of service for the HC Lights left side (docs/07 § 163). */
export async function getLightPlanItems(user: AppUser, planId: string) {
	requirePermission(user, "present.view");
	const rows = await db.servicePlanItem.findMany({
		where: { planId, plan: { deletedAt: null } },
		orderBy: { orderIndex: "asc" },
		select: { id: true, title: true, itemType: true },
	});
	return rows.map((r) => ({ id: r.id, title: r.title, type: r.itemType }));
}
