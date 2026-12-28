"use client";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

export function PrecheckSubmit({
	label = "Pre-check",
	busy = "Pre-checking…",
}: {
	label?: string;
	busy?: string;
}) {
	const { pending } = useFormStatus();
	return (
		<Button type="submit" size="lg" className="rounded-2xl" disabled={pending}>
			{pending ? busy : label}
		</Button>
	);
}
