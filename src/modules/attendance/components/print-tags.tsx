"use client";
// Print tags with the iPad's Print / AirPrint (docs/07 § 69).

import { Printer } from "lucide-react";
import { useEffect } from "react";

export function PrintTagsButton({ label = "Print tags" }: { label?: string }) {
	return (
		<button
			type="button"
			onClick={() => window.print()}
			className="flex h-12 items-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-foreground"
		>
			<Printer className="size-5" aria-hidden="true" />
			{label}
		</button>
	);
}

/** Opens the print sheet once, when asked for. */
export function AutoPrint() {
	useEffect(() => {
		const t = setTimeout(() => window.print(), 300);
		return () => clearTimeout(t);
	}, []);
	return null;
}
