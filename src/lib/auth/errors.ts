// App error classes for server actions and queries.
//
// These are thrown internally (deep in action or query code) and caught at
// the action boundary, where they're converted to the ActionResult error
// shape documented in docs/03-architecture.md § Error shape.
//
// Why custom classes over plain Error + string codes? Stack traces remain
// readable; `instanceof` checks keep the boundary code simple; editors
// autocomplete the `code` literal.

export type AppErrorCode =
	| "UNAUTHORIZED"
	| "FORBIDDEN"
	| "NOT_FOUND"
	| "VALIDATION"
	| "CONFLICT"
	// Catch-all for unmapped errors (e.g., Prisma internals). Action boundaries
	// log the original error before returning UNKNOWN so we retain diagnostics.
	| "UNKNOWN";

/** No authenticated user. Thrown from `getCurrentUser` when session is missing. */
export class UnauthorizedError extends Error {
	readonly code = "UNAUTHORIZED" as const;
	constructor(message = "Not authenticated") {
		super(message);
		this.name = "UnauthorizedError";
	}
}

/** Authenticated but missing permission. Thrown by `requirePermission`. */
export class ForbiddenError extends Error {
	readonly code = "FORBIDDEN" as const;
	constructor(
		public readonly permission: string,
		message = `Forbidden: missing permission "${permission}"`,
	) {
		super(message);
		this.name = "ForbiddenError";
	}
}

/** Resource not found or soft-deleted. */
export class NotFoundError extends Error {
	readonly code = "NOT_FOUND" as const;
	constructor(
		public readonly entityType: string,
		public readonly entityId?: string,
		message = entityId
			? `${entityType} not found: ${entityId}`
			: `${entityType} not found`,
	) {
		super(message);
		this.name = "NotFoundError";
	}
}

/** Input failed Zod parsing or business-rule validation. */
export class ValidationError extends Error {
	readonly code = "VALIDATION" as const;
	constructor(
		message: string,
		public readonly issues?: ReadonlyArray<{
			path: (string | number)[];
			message: string;
		}>,
	) {
		super(message);
		this.name = "ValidationError";
	}
}

/** Unique constraint / state conflict. */
export class ConflictError extends Error {
	readonly code = "CONFLICT" as const;
	constructor(message: string) {
		super(message);
		this.name = "ConflictError";
	}
}
