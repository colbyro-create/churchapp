// Server actions for Production → Lighting (docs/07 § 162). Thin wrappers
// around lighting-db.ts, which checks permission and validates.

"use server";

import { revalidatePath } from "next/cache";
import { type ActionResult, toActionError } from "@/lib/actions/result";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import type { LightingSettings } from "./lighting";
import {
	_saveLightFixtures,
	_saveLightLooks,
	_saveLightSpots,
} from "./lighting-db";

async function call<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
	try {
		return { ok: true, data: await fn() };
	} catch (err) {
		return toActionError(err);
	}
}

export async function saveLightFixturesAction(
	fixtures: unknown[],
): Promise<ActionResult<LightingSettings>> {
	const user = await getCurrentUser();
	const r = await call(() => _saveLightFixtures(user, { fixtures }));
	if (r.ok) {
		revalidatePath("/production", "layout");
		revalidatePath("/lights");
	}
	return r;
}

export async function saveLightLooksAction(
	looks: unknown[],
): Promise<ActionResult<LightingSettings>> {
	const user = await getCurrentUser();
	const r = await call(() => _saveLightLooks(user, { looks }));
	if (r.ok) {
		revalidatePath("/production", "layout");
		revalidatePath("/lights");
	}
	return r;
}

export async function saveLightSpotsAction(
	spots: unknown[],
): Promise<ActionResult<LightingSettings>> {
	const user = await getCurrentUser();
	const r = await call(() => _saveLightSpots(user, { spots }));
	if (r.ok) revalidatePath("/lights");
	return r;
}
