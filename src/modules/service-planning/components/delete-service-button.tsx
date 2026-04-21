"use client";

// Small client-side confirmation wrapper around softDeleteServiceFormAction.
// Same pattern as src/modules/people/components/delete-person-button.tsx;
// both switch to shadcn AlertDialog when we standardize destructive actions.

import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { softDeleteServiceFormAction } from "@/modules/service-planning/actions";

export function DeleteServiceButton({
	id,
	label,
}: {
	id: string;
	label: string;
}) {
	function onSubmit(event: FormEvent<HTMLFormElement>): void {
		const ok = window.confirm(
			`Soft-delete "${label}"? The event and plan will be hidden from listings. Items and assignments are preserved.`,
		);
		if (!ok) event.preventDefault();
	}

	return (
		<form action={softDeleteServiceFormAction} onSubmit={onSubmit}>
			<input type="hidden" name="id" value={id} />
			<Button type="submit" variant="destructive" size="sm">
				Delete
			</Button>
		</form>
	);
}
