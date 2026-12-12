"use server";
// Form actions for church emails (docs/07 § 67).
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError } from "@/lib/actions/result";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import {
	_saveGreeting,
	_sendListEmail,
	_sendTestEmail,
	_setEmailSetting,
} from "./core";

const str = (f: FormData, k: string) => {
	const v = f.get(k);
	return typeof v === "string" ? v : "";
};

function friendly(err: unknown): string {
	const e = toActionError(err);
	if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
	return e.error.issues?.[0]?.message ?? e.error.message;
}

/** Greeting settings page: Save, or "Send me a test" (same form). */
export async function saveGreetingFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const kind = str(formData, "kind");
	let to = "/people/email/greetings";
	try {
		await _saveGreeting(user, {
			kind,
			enabled: formData.get("enabled") === "on",
			subject: str(formData, "subject"),
			body: str(formData, "body"),
		});
		to += `?done=${encodeURIComponent("Saved.")}#${kind}`;
	} catch (err) {
		to += `?msg=${encodeURIComponent(friendly(err))}#${kind}`;
	}
	revalidatePath("/people/email", "layout");
	redirect(to);
}

export async function testGreetingFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const kind = str(formData, "kind");
	let to = "/people/email/greetings";
	try {
		const r = await _sendTestEmail(user, {
			kind,
			subject: str(formData, "subject"),
			body: str(formData, "body"),
		});
		to += `?done=${encodeURIComponent(`Test sent to ${r.to}. (Not saved yet — tap Save to keep changes.)`)}#${kind}`;
	} catch (err) {
		to += `?msg=${encodeURIComponent(friendly(err))}#${kind}`;
	}
	redirect(to);
}

export type ComposeState = {
	msg?: string;
	done?: string;
	subject: string;
	body: string;
	/** Bumps so the form remounts with the returned text. */
	n: number;
};

/** The compose form: "Send me a test" or "Send". */
export async function composeListEmailAction(
	prev: ComposeState,
	formData: FormData,
): Promise<ComposeState> {
	const user = await getCurrentUser();
	const subject = str(formData, "subject");
	const body = str(formData, "body");
	const keep = { subject, body, n: prev.n + 1 };
	if (str(formData, "intent") === "test") {
		try {
			const r = await _sendTestEmail(user, { kind: "list", subject, body });
			return { ...keep, done: `Test sent to ${r.to}.` };
		} catch (err) {
			return { ...keep, msg: friendly(err) };
		}
	}
	let id: string;
	try {
		id = (
			await _sendListEmail(user, {
				listId: str(formData, "listId"),
				subject,
				body,
			})
		).id;
	} catch (err) {
		return { ...keep, msg: friendly(err) };
	}
	revalidatePath("/people/email", "layout");
	redirect(`/people/email/${id}?done=${encodeURIComponent("Sending now.")}`);
}

/** The public "stop these emails" page. */
export async function emailSettingFormAction(formData: FormData) {
	const token = str(formData, "token");
	const stop = str(formData, "stop") === "1";
	let to = `/email-settings/${encodeURIComponent(token)}`;
	try {
		await _setEmailSetting({ token, stop });
		to += `?done=${stop ? "stopped" : "started"}`;
	} catch {
		to += "?done=error";
	}
	redirect(to);
}
