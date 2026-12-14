// Team look (docs/07 § 88): icon, colour, description and an optional
// uploaded logo, shown on the members app Serving page. Perm team.manage.

"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { type ActionResult, toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import {
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { deleteObject, isStorageConfigured, putObject } from "@/lib/storage/s3";
import { MAX_EVENT_IMAGE_BYTES } from "@/modules/calendar/image-limits";
import { requireTeamAccess } from "./team-access";
import { isTeamColor, isTeamIcon } from "./team-look";

const lookSchema = z.object({
	id: z.string().min(1),
	icon: z
		.string()
		.transform((v) => v || null)
		.refine((v) => v === null || isTeamIcon(v), "Pick an icon."),
	color: z
		.string()
		.transform((v) => v || null)
		.refine((v) => v === null || isTeamColor(v), "Pick a colour."),
	description: z
		.string()
		.trim()
		.max(300, "Keep it under 300 letters.")
		.transform((v) => v || null),
});

async function liveTeam(id: string) {
	const team = await db.ministry.findFirst({
		where: { id, isActive: true },
		select: { id: true, iconImageKey: true },
	});
	if (!team) throw new NotFoundError("Team", id);
	return team;
}

export async function _saveTeamLook(user: AppUser, input: unknown) {
	const v = lookSchema.parse(input);
	await requireTeamAccess(user, "team.manage", v.id);
	await liveTeam(v.id);
	await db.ministry.update({
		where: { id: v.id },
		data: { icon: v.icon, color: v.color, description: v.description },
	});
	await audit({
		actorUserId: user.id,
		action: "team.look_changed",
		entityType: "Ministry",
		entityId: v.id,
		metadata: { icon: v.icon, color: v.color },
	});
	return { id: v.id };
}

const isJpeg = (b: Uint8Array) =>
	b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

export async function _setTeamLogo(
	user: AppUser,
	input: { teamId: string; bytes: Uint8Array },
	{
		store = putObject,
		remove = deleteObject,
		storageOn = isStorageConfigured,
	}: {
		store?: typeof putObject;
		remove?: typeof deleteObject;
		storageOn?: () => boolean;
	} = {},
): Promise<{ key: string }> {
	await requireTeamAccess(user, "team.manage", String(input.teamId));
	if (
		input.bytes.length === 0 ||
		input.bytes.length > MAX_EVENT_IMAGE_BYTES ||
		!isJpeg(input.bytes)
	) {
		throw new ValidationError(
			"That picture couldn't be used. Try a different one.",
			[{ path: ["image"], message: "JPEG up to 1.5 MB" }],
		);
	}
	const team = await liveTeam(String(input.teamId));
	if (!storageOn())
		throw new ForbiddenError("Picture storage isn't set up yet.");
	const key = `teams/${team.id}/${randomUUID()}.jpg`;
	await store(key, input.bytes, "image/jpeg");
	await db.ministry.update({
		where: { id: team.id },
		data: { iconImageKey: key },
	});
	if (team.iconImageKey) await remove(team.iconImageKey);
	return { key };
}

export async function _removeTeamLogo(
	user: AppUser,
	teamId: string,
	{ remove = deleteObject }: { remove?: typeof deleteObject } = {},
): Promise<void> {
	await requireTeamAccess(user, "team.manage", teamId);
	const team = await liveTeam(teamId);
	if (!team.iconImageKey) return;
	await db.ministry.update({
		where: { id: team.id },
		data: { iconImageKey: null },
	});
	await remove(team.iconImageKey);
}

function refresh() {
	revalidatePath("/services", "layout");
	revalidatePath("/my/serving", "layout");
}

export async function uploadTeamLogoAction(
	formData: FormData,
): Promise<ActionResult<null>> {
	try {
		const user = await getCurrentUser();
		const file = formData.get("image");
		if (!(file instanceof Blob))
			throw new ValidationError("Choose a picture first.", []);
		await _setTeamLogo(user, {
			teamId: String(formData.get("teamId") ?? ""),
			bytes: new Uint8Array(await file.arrayBuffer()),
		});
		refresh();
		return { ok: true, data: null };
	} catch (err) {
		return toActionError(err);
	}
}

export async function removeTeamLogoAction(
	teamId: string,
): Promise<ActionResult<null>> {
	try {
		const user = await getCurrentUser();
		await _removeTeamLogo(user, teamId);
		refresh();
		return { ok: true, data: null };
	} catch (err) {
		return toActionError(err);
	}
}

const str = (f: FormData, k: string) => {
	const v = f.get(k);
	return typeof v === "string" ? v : "";
};

export async function saveTeamLookFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	const to = `/services/teams/${encodeURIComponent(id)}?tab=settings`;
	let note = "done=Saved";
	try {
		await _saveTeamLook(user, {
			id,
			icon: str(formData, "icon"),
			color: str(formData, "color"),
			description: str(formData, "description"),
		});
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		note = `msg=${encodeURIComponent(e.error.issues?.[0]?.message ?? e.error.message)}`;
	}
	refresh();
	redirect(`${to}&${note}`);
}
