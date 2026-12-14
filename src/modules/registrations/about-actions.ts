// A registration's own details (docs/07 § 79): make one on its own (no
// calendar event), and edit its name, description, place, dates and who
// can see it. registration.manage.
// Connected to a calendar event, its dates come from the event and the
// "who can see" settings follow the event, so those fields are ignored.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit/log";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { failure, type RegFormState, str } from "./form-helpers";
import { liveRegistration } from "./info";
import {
	registrationAboutSchema,
	updateRegistrationAboutSchema,
} from "./schema";
import { parseWhen } from "./when";

type About = ReturnType<typeof registrationAboutSchema.parse>;

async function whenOf(f: About) {
	const { timezone } = await getChurchPlace();
	const w = parseWhen(f, timezone);
	if (!w.ok) {
		throw new ValidationError(w.message, [
			{ path: [w.field], message: w.message },
		]);
	}
	return w.when;
}

function needName(name: string) {
	if (!name) {
		throw new ValidationError("Give it a name.", [
			{ path: ["name"], message: "Give it a name." },
		]);
	}
}

/** A registration on its own — not on the calendar. */
export async function _createStandaloneRegistration(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = registrationAboutSchema.parse(input);
	requirePermission(user, "registration.manage");
	needName(f.name);
	const when = await whenOf(f);
	return db.$transaction(async (tx) => {
		const r = await tx.registration.create({
			data: {
				name: f.name,
				description: f.description ?? null,
				location: f.location ?? null,
				...when,
				showInApp: f.showInApp,
				guestsAllowed: f.guestsAllowed,
				featured: f.featured,
				createdByUserId: user.id,
			},
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.created",
				entityType: "Registration",
				entityId: r.id,
				metadata: { name: f.name, onItsOwn: true },
			},
			tx,
		);
		return r;
	});
}

export async function _updateRegistrationAbout(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const f = updateRegistrationAboutSchema.parse(input);
	requirePermission(user, "registration.manage");
	const r = await db.registration.findFirst({
		where: { id: f.id, ...liveRegistration },
		select: { id: true, eventId: true },
	});
	if (!r) throw new NotFoundError("Registration", f.id);
	const connected = Boolean(r.eventId);
	const has = (p: (typeof f.parts)[number]) => f.parts.includes(p);
	// On its own it needs a name; connected, blank = the event's name.
	if (has("basics") && !connected) needName(f.name);
	// Connected, the dates and who can see it follow the event.
	const data = {
		...(has("basics")
			? {
					name: f.name || null,
					description: f.description ?? null,
					location: f.location ?? null,
				}
			: {}),
		...(has("dates") && !connected ? await whenOf(f) : {}),
		...(has("visibility") ? { featured: f.featured } : {}),
		...(has("visibility") && !connected
			? { showInApp: f.showInApp, guestsAllowed: f.guestsAllowed }
			: {}),
	};
	await db.$transaction(async (tx) => {
		await tx.registration.update({ where: { id: r.id }, data });
		await audit(
			{
				actorUserId: user.id,
				action: "registration.about_updated",
				entityType: "Registration",
				entityId: r.id,
				metadata: { name: f.name || null, connected, parts: f.parts },
			},
			tx,
		);
	});
}

export type AboutFormState = RegFormState & {
	/** What was typed, kept when saving fails. */
	values?: Record<string, string>;
};

function kept(err: unknown, prev: AboutFormState, formData: FormData) {
	const values: Record<string, string> = {};
	for (const [k, v] of formData.entries()) {
		if (typeof v === "string") values[k] = v;
	}
	return { ...failure(err, prev), values };
}

function aboutFields(formData: FormData) {
	return {
		name: str(formData, "name"),
		description: str(formData, "description"),
		location: str(formData, "location"),
		startDate: str(formData, "startDate"),
		startTime: str(formData, "startTime"),
		endDate: str(formData, "endDate"),
		endTime: str(formData, "endTime"),
		showInApp: formData.get("showInApp") === "on",
		guestsAllowed: formData.get("guestsAllowed") === "on",
		featured: formData.get("featured") === "on",
	};
}

export async function createStandaloneRegistrationFormAction(
	prev: AboutFormState,
	formData: FormData,
): Promise<AboutFormState> {
	const user = await getCurrentUser();
	let id: string;
	try {
		id = (await _createStandaloneRegistration(user, aboutFields(formData))).id;
	} catch (err) {
		return kept(err, prev, formData);
	}
	revalidatePath("/registrations");
	// Next step: Date & calendar (docs/07 § 97).
	redirect(`/registrations/${id}/configuration/calendar?new=1`);
}

export async function updateRegistrationAboutFormAction(
	prev: AboutFormState,
	formData: FormData,
): Promise<AboutFormState> {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	const parts = str(formData, "parts")
		.split(",")
		.map((p) => p.trim())
		.filter(Boolean);
	try {
		await _updateRegistrationAbout(user, {
			id,
			...aboutFields(formData),
			...(parts.length ? { parts } : {}),
		});
	} catch (err) {
		return kept(err, prev, formData);
	}
	revalidatePath("/registrations");
	revalidatePath("/my");
	// Back to the step the form was on (docs/07 § 97).
	const back = str(formData, "back");
	redirect(
		back.startsWith(`/registrations/${id}/configuration`)
			? `${back}${back.includes("?") ? "&" : "?"}saved=1`
			: `/registrations/${id}/configuration?saved=1`,
	);
}
