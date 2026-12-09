// Shared ActionResult type + error boundary for server actions.
//
// Convention (docs/03-architecture.md § Error shape):
//   • Internal helpers (`_verbNoun(user, input)`) throw typed errors on
//     failure: ForbiddenError, NotFoundError, ValidationError, etc.
//   • The public server action is a thin wrapper — it resolves the current
//     user, catches the typed errors, and returns ActionResult<T>.
//   • UI never sees raw thrown errors; it pattern-matches on `result.error.code`.

import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import {
	type AppErrorCode,
	ConflictError,
	ForbiddenError,
	NotFoundError,
	UnauthorizedError,
	ValidationError,
} from "@/lib/auth/errors";

export type ActionError = {
	code: AppErrorCode;
	message: string;
	issues?: ReadonlyArray<{
		path: ReadonlyArray<string | number>;
		message: string;
	}>;
};

export type ActionResult<T = void> =
	| { ok: true; data: T }
	| { ok: false; error: ActionError };

/** Convert any caught error into the ActionResult failure shape. */
export function toActionError(err: unknown): { ok: false; error: ActionError } {
	// Let Next.js redirects (e.g. the two-step gate) and notFound() through.
	unstable_rethrow(err);
	if (err instanceof ForbiddenError) {
		return { ok: false, error: { code: "FORBIDDEN", message: err.message } };
	}
	if (err instanceof NotFoundError) {
		return { ok: false, error: { code: "NOT_FOUND", message: err.message } };
	}
	if (err instanceof ValidationError) {
		return {
			ok: false,
			error: {
				code: "VALIDATION",
				message: err.message,
				issues: err.issues,
			},
		};
	}
	if (err instanceof UnauthorizedError) {
		return { ok: false, error: { code: "UNAUTHORIZED", message: err.message } };
	}
	if (err instanceof ConflictError) {
		return { ok: false, error: { code: "CONFLICT", message: err.message } };
	}
	if (err instanceof ZodError) {
		return {
			ok: false,
			error: {
				code: "VALIDATION",
				message: "Input validation failed",
				issues: err.issues.map((i) => ({
					// Zod's `path` is PropertyKey[] (can include symbols). Our public
					// shape is string|number only — drop symbols.
					path: i.path.filter(
						(p): p is string | number =>
							typeof p === "string" || typeof p === "number",
					),
					message: i.message,
				})),
			},
		};
	}
	// Unmapped — log so it's not silently swallowed. Replace with proper error
	// monitoring (Sentry, etc.) when that ships (see docs/03 § What we are deferring).
	console.error("Unhandled action error:", err);
	return {
		ok: false,
		error: { code: "UNKNOWN", message: "Unexpected error" },
	};
}
