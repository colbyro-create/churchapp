"use server";
// Form actions for stations + labels (docs/07 § 73). Permissions are
// checked inside the core functions.

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { toActionError } from "@/lib/actions/result";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { STATION_COOKIE } from "./label-rules";
import {
	_launchStation,
	_removeStation,
	_saveLabel,
	_saveStation,
} from "./stations";

const str = (f: FormData, k: string) => {
	const v = f.get(k);
	return typeof v === "string" ? v : "";
};

function friendly(err: unknown): string {
	const e = toActionError(err);
	if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
	return e.error.issues?.[0]?.message ?? e.error.message;
}

const back = (path: string, key: "msg" | "done", text: string) =>
	`${path}?${key}=${encodeURIComponent(text)}`;

export async function saveStationFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let to: string;
	try {
		const id = str(formData, "id");
		await _saveStation(user, {
			id: id || undefined,
			name: str(formData, "name"),
			checkinEventId: str(formData, "checkinEventId"),
			printMode: str(formData, "printMode") === "off" ? "off" : "airprint",
			labelStock: str(formData, "labelStock") as "brother_62x100",
		});
		to = back(
			"/checkins/stations",
			"done",
			id ? "Station saved." : "Station added.",
		);
	} catch (err) {
		to = back("/checkins/stations", "msg", friendly(err));
	}
	revalidatePath("/checkins/stations");
	redirect(to);
}

export async function removeStationFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let to: string;
	try {
		await _removeStation(user, str(formData, "id"));
		to = back("/checkins/stations", "done", "Station removed.");
	} catch (err) {
		to = back("/checkins/stations", "msg", friendly(err));
	}
	revalidatePath("/checkins/stations");
	redirect(to);
}

export async function launchStationFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	let to: string;
	try {
		const r = await _launchStation(user, id);
		(await cookies()).set(STATION_COOKIE, id, {
			httpOnly: true,
			sameSite: "lax",
			secure: process.env.NODE_ENV === "production",
			path: "/",
			maxAge: 60 * 60 * 24 * 365,
		});
		to = r.eventId ? `/station/${r.eventId}` : "/station";
	} catch (err) {
		to = back("/checkins/stations", "msg", friendly(err));
	}
	revalidatePath("/checkins/stations");
	redirect(to);
}

export async function saveLabelFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const on = (k: string) => formData.get(k) === "on";
	let to: string;
	try {
		await _saveLabel(user, {
			kind: str(formData, "kind") === "parent" ? "parent" : "child",
			showLastName: on("showLastName"),
			showRoom: on("showRoom"),
			showEvent: on("showEvent"),
			showDate: on("showDate"),
			showAllergies: on("showAllergies"),
			message: str(formData, "message"),
		});
		to = back("/checkins/labels", "done", "Label saved.");
	} catch (err) {
		to = back("/checkins/labels", "msg", friendly(err));
	}
	revalidatePath("/checkins/labels");
	redirect(to);
}
