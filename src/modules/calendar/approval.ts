// Event approvals (docs/07 § 30). Pure; unit-tested.

export type ApprovalStatus = "pending" | "approved" | "rejected";

/**
 * Status for an event being saved or moved.
 * - Calendar doesn't need approval → approved.
 * - Saved by someone who can't approve → pending (again, even if it was
 *   approved before: the change needs a fresh look).
 * - Saved by an approver → keeps what it had (a new event is approved).
 */
export function statusOnSave(p: {
	requiresApproval: boolean;
	canApprove: boolean;
	previous?: ApprovalStatus;
}): ApprovalStatus {
	if (!p.requiresApproval) return "approved";
	if (!p.canApprove) return "pending";
	return p.previous ?? "approved";
}

/** Columns to write with a status (clears old decisions when pending). */
export function approvalColumns(status: ApprovalStatus) {
	return status === "pending"
		? {
				approvalStatus: status,
				approvedByUserId: null,
				approvedAt: null,
				approvalNote: null,
			}
		: { approvalStatus: status };
}
