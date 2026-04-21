"use client";

// Small client-side confirmation wrapper around softDeletePersonFormAction.
// Phase 3b uses window.confirm for simplicity; swap for shadcn AlertDialog
// when we have more destructive actions to standardize on.

import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { softDeletePersonFormAction } from "@/modules/people/actions";

export function DeletePersonButton({ id, name }: { id: string; name: string }) {
	function onSubmit(event: FormEvent<HTMLFormElement>): void {
		const ok = window.confirm(
			`Soft-delete ${name}? They'll be hidden from the directory but can be restored by an admin.`,
		);
		if (!ok) event.preventDefault();
	}

	return (
		<form action={softDeletePersonFormAction} onSubmit={onSubmit}>
			<input type="hidden" name="id" value={id} />
			<Button type="submit" variant="destructive" size="sm">
				Delete
			</Button>
		</form>
	);
}
