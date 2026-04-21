"use client";

// Client-side confirm wrapper around removePlanItemFormAction. Items are
// HARD-deleted (not soft-deleted) so the confirm text mentions that
// explicitly.

import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { removePlanItemFormAction } from "@/modules/service-planning/items/actions";

export function RemovePlanItemButton({
	id,
	planId,
	label,
}: {
	id: string;
	planId: string;
	label: string;
}) {
	function onSubmit(event: FormEvent<HTMLFormElement>): void {
		const ok = window.confirm(
			`Remove "${label}" from the plan? This cannot be undone.`,
		);
		if (!ok) event.preventDefault();
	}

	return (
		<form action={removePlanItemFormAction} onSubmit={onSubmit}>
			<input type="hidden" name="id" value={id} />
			<input type="hidden" name="planId" value={planId} />
			<Button type="submit" variant="ghost" size="sm" aria-label="Remove item">
				×
			</Button>
		</form>
	);
}
