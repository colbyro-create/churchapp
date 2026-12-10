"use client";

// A submit button that asks "Are you sure?" first (remove, delete).

import type { MouseEvent, ReactNode } from "react";
import { Button } from "@/components/ui/button";

export function ConfirmSubmit({
	message,
	children,
	variant = "ghost",
	size = "sm",
	className,
}: {
	message: string;
	children: ReactNode;
	variant?: "ghost" | "outline" | "destructive";
	size?: "sm" | "default";
	className?: string;
}) {
	function onClick(event: MouseEvent<HTMLButtonElement>) {
		if (!window.confirm(message)) event.preventDefault();
	}
	return (
		<Button
			type="submit"
			variant={variant}
			size={size}
			className={className}
			onClick={onClick}
		>
			{children}
		</Button>
	);
}
