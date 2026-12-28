// Server actions for Heart City Present step 3 (docs/07 § 127). Thin
// wrappers: who's asking → the `_verbNoun` function in live.ts (which checks
// permission and validates) → a result the browser can use.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionResult, toActionError } from "@/lib/actions/result";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import {
	_addMessage,
	_callParent,
	_ccliReportCsv,
	_importSong,
	_lookUpEsv,
	_saveAnnotations,
	_saveMacros,
	_saveMidi,
	_saveScreens,
	_saveSermon,
	_saveThemes,
	_sendCommand,
	_setCcliLicense,
	_setMessageStatus,
	_setQuickTitle,
	_syncOperator,
	_syncRemote,
	type OperatorSync,
} from "./live";
import type { RemoteCommand } from "./live-rules";

async function call<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
	try {
		return { ok: true, data: await fn() };
	} catch (err) {
		return toActionError(err);
	}
}

export async function syncOperatorAction(input: {
	planId: string;
	state?: unknown;
	after: number;
}): Promise<ActionResult<OperatorSync>> {
	const user = await getCurrentUser();
	return call(() => _syncOperator(user, input));
}

export async function syncRemoteAction(input: {
	planId: string;
	version: number;
}) {
	const user = await getCurrentUser();
	return call(() => _syncRemote(user, input));
}

export async function sendCommandAction(input: {
	planId: string;
	command: RemoteCommand;
}) {
	const user = await getCurrentUser();
	return call(() => _sendCommand(user, input));
}

export async function setMessageStatusAction(input: {
	id: string;
	status: "shown" | "done";
}) {
	const user = await getCurrentUser();
	return call(() => _setMessageStatus(user, input));
}

export async function addMessageAction(text: string) {
	const user = await getCurrentUser();
	return call(() => _addMessage(user, text));
}

export async function saveSermonAction(input: {
	planItemId: string;
	sermon: unknown;
}) {
	const user = await getCurrentUser();
	const r = await call(() => _saveSermon(user, input));
	if (r.ok) {
		revalidatePath("/services", "layout");
		revalidatePath("/present", "layout");
	}
	return r;
}

export async function saveAnnotationsAction(input: {
	planItemId: string;
	data: unknown;
}) {
	const user = await getCurrentUser();
	return call(() => _saveAnnotations(user, input));
}

export async function lookUpEsvAction(ref: string) {
	const user = await getCurrentUser();
	return call(() => _lookUpEsv(user, { ref }));
}

export async function ccliReportCsvAction(input: { from: string; to: string }) {
	const user = await getCurrentUser();
	return call(() => _ccliReportCsv(user, input));
}

// ─── Form actions (plain forms, redirect back) ─────────────────────────────

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

function backTo(path: string, key: "msg" | "done", text: string): never {
	const sep = path.includes("?") ? "&" : "?";
	redirect(`${path}${sep}${key}=${encodeURIComponent(text)}`);
}

async function form(
	to: string,
	fn: () => Promise<unknown>,
	done: string,
): Promise<never> {
	let msg: string | null = null;
	try {
		await fn();
	} catch (err) {
		const e = toActionError(err);
		if (
			e.ok === false &&
			(e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN")
		)
			throw err;
		if (e.ok === false) msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	revalidatePath("/services", "layout");
	revalidatePath("/present", "layout");
	if (msg) backTo(to, "msg", msg);
	backTo(to, "done", done);
}

/** Kids station "Call parent" button. */
export async function callParentFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const eventId = str(formData, "eventId");
	const to = /^[\w-]{1,64}$/.test(eventId)
		? `/station/${eventId}/rooms`
		: "/station";
	let msg: string | null = null;
	try {
		await _callParent(user, { id: str(formData, "checkinId") });
	} catch (err) {
		const e = toActionError(err);
		if (
			e.ok === false &&
			(e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN")
		)
			throw err;
		if (e.ok === false) msg = e.error.message;
	}
	if (msg) backTo(to, "msg", msg);
	backTo(to, "done", "Sent to the screen — the Present team will put it up.");
}

export async function saveThemesFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const themes: Record<string, Record<string, unknown>> = {};
	for (const kind of ["lyrics", "scripture", "words"]) {
		themes[kind] = {
			size: Number(str(formData, `${kind}.size`)),
			place: str(formData, `${kind}.place`),
			shade: str(formData, `${kind}.shade`),
			font: str(formData, `${kind}.font`),
			caps: formData.get(`${kind}.caps`) === "on",
		};
	}
	return form(
		"/slides/looks",
		() => _saveThemes(user, { themes }),
		"Looks saved.",
	);
}

export async function setCcliLicenseFormAction(formData: FormData) {
	const user = await getCurrentUser();
	return form(
		"/slides/looks",
		() => _setCcliLicense(user, { license: str(formData, "license") }),
		"CCLI licence saved.",
	);
}

export async function setQuickTitleFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const back = str(formData, "back") === "/present" ? "/present" : "/slides";
	return form(
		back,
		() => _setQuickTitle(user, { title: str(formData, "title") }),
		"Name saved.",
	);
}

export async function importSongFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let id = "";
	let msg: string | null = null;
	try {
		id = (await _importSong(user, { text: str(formData, "text") })).id;
	} catch (err) {
		const e = toActionError(err);
		if (
			e.ok === false &&
			(e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN")
		)
			throw err;
		if (e.ok === false) msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	if (msg) backTo("/slides/songs/import", "msg", msg);
	revalidatePath("/services", "layout");
	backTo(`/slides/songs/${id}`, "done", "Song added — check the parts.");
}

/** docs/07 § 132: the screens page saves the whole list as JSON. */
export async function saveScreensAction(data: unknown) {
	const user = await getCurrentUser();
	const r = await call(() => _saveScreens(user, { data }));
	if (r.ok) revalidatePath("/slides/screens");
	return r;
}

export async function saveMacrosAction(macros: unknown[]) {
	const user = await getCurrentUser();
	const r = await call(() => _saveMacros(user, { macros }));
	if (r.ok) revalidatePath("/slides/buttons");
	return r;
}

/** docs/07 § 133: the tracks link page saves the whole cue map. */
export async function saveMidiAction(data: unknown) {
	const user = await getCurrentUser();
	const r = await call(() => _saveMidi(user, { data }));
	if (r.ok) revalidatePath("/slides/tracks");
	return r;
}
