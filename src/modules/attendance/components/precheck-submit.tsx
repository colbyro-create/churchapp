"use client";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

export function PrecheckSubmit() {
	const { pending } = useFormStatus();
	return (
		<Button type="submit" size="lg" className="rounded-2xl" disabled={pending}>
			{pending ? "Pre-checking…" : "Pre-check"}
		</Button>
	);
}
