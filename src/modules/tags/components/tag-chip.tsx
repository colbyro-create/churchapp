import Link from "next/link";
import { cn } from "@/lib/utils";

export function TagChip({
	name,
	href,
	className,
}: {
	name: string;
	href?: string;
	className?: string;
}) {
	const cls = cn(
		"inline-flex max-w-full items-center truncate rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-primary text-xs",
		className,
	);
	return href ? (
		<Link href={href} className={cn(cls, "hover:bg-primary/20")}>
			{name}
		</Link>
	) : (
		<span className={cls}>{name}</span>
	);
}
