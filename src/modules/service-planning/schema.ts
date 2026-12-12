// Zod input schemas for service-planning actions.
//
// Phase 4 focuses on the service lifecycle: create a service (= Event +
// ServicePlan in one transaction), edit metadata, soft-delete. Items and
// assignments land in Phase 5 and 6 respectively.

import { z } from "zod";

// <input type="datetime-local"> sends "YYYY-MM-DDTHH:MM" with no timezone.
// The action interprets this as campus-local time via fromCampusLocal().
const datetimeLocalSchema = z
	.string()
	.regex(
		/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
		"Use YYYY-MM-DDTHH:MM (datetime-local input).",
	);

export const planStatusSchema = z.enum(["draft", "scheduled", "completed"]);

const serviceFields = {
	name: z.string().min(1, "Required").max(200),
	campusId: z.string().min(1, "Campus is required"),
	location: z.string().max(200).nullable().optional(),
	startsAt: datetimeLocalSchema,
	endsAt: datetimeLocalSchema.nullable().optional(),
	notes: z.string().max(5000).nullable().optional(),
	/** Kind of service and sermon series (docs/07 § 59). */
	serviceTypeId: z.string().min(1).nullable().optional(),
	seriesTitle: z.string().trim().max(120).nullable().optional(),
} as const;

/** Create a service: makes an Event (type=service) + attached ServicePlan. */
export const createServiceSchema = z.object({
	...serviceFields,
	/** Copy this template's order and team needs (must be the same type). */
	templateId: z.string().min(1).nullable().optional(),
	/** Check-ins & headcounts for this service (docs/07 § 71). Default on. */
	checkinsOn: z.boolean().optional(),
});
export type CreateServiceInput = z.infer<typeof createServiceSchema>;

/** Update an existing service's event + plan metadata (id is the plan id). */
export const updateServiceSchema = z.object({
	id: z.string().min(1),
	...serviceFields,
	status: planStatusSchema,
});
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;

export const softDeleteServiceSchema = z.object({
	id: z.string().min(1),
});
export type SoftDeleteServiceInput = z.infer<typeof softDeleteServiceSchema>;
