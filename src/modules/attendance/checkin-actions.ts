"use server";
// Form actions for kids check-in (docs/07 § 69). Every one checks permissions
// inside the core function it calls.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError } from "@/lib/actions/result";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import {
	_addFamily,
	_addRoom,
	_checkIn,
	_checkOut,
	_undoCheckin,
	_updateRoom,
} from "./checkin";
import { _cancelPrecheck, _precheck } from "./precheck";

const str = (f: FormData, k: string) => {
	const v = f.get(k);
	return typeof v === "string" ? v : "";
};

function friendly(err: unknown): string {
	const e = toActionError(err);
	if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
	return e.error.issues?.[0]?.message ?? e.error.message;
}

const withMsg = (path: string, key: "msg" | "done", text: string) =>
	`${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(text)}`;

const ID = /^[\w-]{1,40}$/;
const safeId = (v: string) => (ID.test(v) ? v : "x");

function refresh() {
	revalidatePath("/station", "layout");
	revalidatePath("/checkins", "layout");
	revalidatePath("/attendance");
}

export async function checkInFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const eventId = safeId(str(formData, "eventId"));
	const householdId = safeId(str(formData, "householdId"));
	const picks: { personId: string; roomId: string; sticker: string }[] = [];
	for (const [k, v] of formData.entries()) {
		if (!k.startsWith("pick_") || v !== "on") continue;
		const personId = k.slice(5);
		picks.push({
			personId,
			roomId: str(formData, `room_${personId}`),
			sticker: str(formData, `sticker_${personId}`).slice(0, 12),
		});
	}
	let to: string;
	try {
		const r = await _checkIn(user, {
			eventId,
			householdId,
			key: str(formData, "key"),
			picks,
		});
		to = r.stickers
			? withMsg(
					`/station/${eventId}`,
					"done",
					`Checked in with sticker ${r.code.split("-").join(", ")}. No tags to print.`,
				)
			: `/station/${eventId}/tags/${r.sessionId}?code=${r.code}`;
	} catch (err) {
		to = withMsg(
			`/station/${eventId}/family/${householdId}`,
			"msg",
			friendly(err),
		);
	}
	refresh();
	redirect(to);
}

export async function checkOutFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const eventId = safeId(str(formData, "eventId"));
	const code = str(formData, "code")
		.replace(/[^A-Za-z0-9]/g, "")
		.slice(0, 8);
	const back = `/station/${eventId}/pickup?code=${code}`;
	let to: string;
	try {
		const r = await _checkOut(user, {
			eventId,
			ids: formData.getAll("id").filter((v) => typeof v === "string"),
		});
		to = withMsg(
			`/station/${eventId}/pickup`,
			"done",
			r.count === 1 ? "1 child picked up." : `${r.count} children picked up.`,
		);
	} catch (err) {
		to = withMsg(back, "msg", friendly(err));
	}
	refresh();
	redirect(to);
}

export async function undoCheckinFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const eventId = safeId(str(formData, "eventId"));
	let to: string;
	try {
		await _undoCheckin(user, {
			eventId,
			checkinId: str(formData, "checkinId"),
		});
		to = withMsg(`/station/${eventId}/rooms`, "done", "Check-in removed.");
	} catch (err) {
		to = withMsg(`/station/${eventId}/rooms`, "msg", friendly(err));
	}
	refresh();
	redirect(to);
}

export async function addFamilyFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const eventId = safeId(str(formData, "eventId"));
	const kids: { firstName: string; lastName: string; birthdate: string }[] = [];
	for (let i = 0; i < 8; i++) {
		const firstName = str(formData, `kid_first_${i}`).trim();
		const birthdate = str(formData, `kid_birth_${i}`).trim();
		if (!firstName && !birthdate) continue;
		kids.push({
			firstName,
			lastName: str(formData, `kid_last_${i}`),
			birthdate,
		});
	}
	let to: string;
	try {
		const r = await _addFamily(user, {
			parentFirst: str(formData, "parentFirst"),
			parentLast: str(formData, "parentLast"),
			phone: str(formData, "phone"),
			kids,
		});
		to = `/station/${eventId}/family/${r.householdId}`;
	} catch (err) {
		to = withMsg(`/station/${eventId}/new-family`, "msg", friendly(err));
	}
	refresh();
	redirect(to);
}

/** Ages are typed in whole years: "from 3" and "under 6". */
function roomFields(f: FormData) {
	const years = (k: string) => {
		const v = str(f, k).trim();
		if (v === "") return "";
		const n = Number(v);
		return Number.isFinite(n) ? String(Math.round(n * 12)) : "x";
	};
	const under = years("underYears");
	return {
		name: str(f, "name"),
		minMonths: years("fromYears"),
		maxMonths:
			under === "" || under === "x" ? under : String(Number(under) - 1),
		minGrade: str(f, "minGrade"),
		maxGrade: str(f, "maxGrade"),
		categoryId: str(f, "categoryId"),
		capacity: str(f, "capacity"),
	};
}

export async function addRoomFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const eventId = safeId(str(formData, "eventId"));
	const back = `/checkins/${eventId}/settings`;
	let to: string;
	try {
		await _addRoom(user, { eventId, ...roomFields(formData) });
		to = withMsg(back, "done", "Room added.");
	} catch (err) {
		to = withMsg(back, "msg", friendly(err));
	}
	refresh();
	redirect(`${to}#rooms`);
}

export async function updateRoomFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const eventId = safeId(str(formData, "eventId"));
	const back = `/checkins/${eventId}/settings`;
	const toggle = str(formData, "isActive");
	let to: string;
	try {
		await _updateRoom(
			user,
			toggle
				? { roomId: str(formData, "roomId"), isActive: toggle }
				: { roomId: str(formData, "roomId"), ...roomFields(formData) },
		);
		to = withMsg(back, "done", "Room saved.");
	} catch (err) {
		to = withMsg(back, "msg", friendly(err));
	}
	refresh();
	redirect(`${to}#rooms`);
}

// ─── Members app: parent pre-check (docs/07 § 70) ───────────────────────────

export async function precheckFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let to: string;
	try {
		const r = await _precheck(user, {
			eventId: str(formData, "eventId"),
			key: str(formData, "key"),
			personIds: formData
				.getAll("personId")
				.filter((v) => typeof v === "string"),
		});
		to = withMsg(
			"/my/check-in",
			"done",
			`Pre-checked! Show code ${r.codes.join(" / ")} at the kids desk when you arrive.`,
		);
	} catch (err) {
		to = withMsg("/my/check-in", "msg", friendly(err));
	}
	refresh();
	revalidatePath("/my/check-in");
	redirect(to);
}

export async function cancelPrecheckFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let to: string;
	try {
		await _cancelPrecheck(user, { sessionId: str(formData, "sessionId") });
		to = withMsg("/my/check-in", "done", "Pre-check cancelled.");
	} catch (err) {
		to = withMsg("/my/check-in", "msg", friendly(err));
	}
	refresh();
	revalidatePath("/my/check-in");
	redirect(to);
}
