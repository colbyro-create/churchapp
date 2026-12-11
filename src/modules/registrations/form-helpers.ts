// Small helpers shared by the registrations form actions. Plain module (not
// "use server"), so it can export non-async values.

import { toActionError } from "@/lib/actions/result";

export function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

export type RegFormState = { error?: string; field?: string; attempt: number };

/** Turn an expected error into form state; forbidden / unknown re-throw. */
export function failure(err: unknown, prev: RegFormState): RegFormState {
	const e = toActionError(err);
	if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
	const issue = e.error.issues?.[0];
	return {
		error: issue?.message ?? e.error.message,
		field: issue?.path?.[0]?.toString(),
		attempt: (prev?.attempt ?? 0) + 1,
	};
}

export function ok(prev: RegFormState): RegFormState {
	return { attempt: (prev?.attempt ?? 0) + 1 };
}
