import { ChevronLeft } from "lucide-react";
import Link from "next/link";

/**
 * The big round back button (docs/07 § 75): a 48px circle with an arrow,
 * then where it goes. The whole thing is one easy tap target.
 */
export function BackLink({
	href,
	children,
	className = "",
}: {
	href: string;
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<Link
			href={href}
			className={`group inline-flex min-h-12 w-fit max-w-full items-center gap-3 rounded-full pr-3 font-semibold text-base text-muted-foreground hover:text-foreground print:hidden ${className}`}
		>
			<span className="flex size-12 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm transition group-hover:bg-muted group-active:scale-95">
				<ChevronLeft className="size-7" strokeWidth={2.25} aria-hidden="true" />
			</span>
			<span className="truncate">
				<span className="sr-only">Back to </span>
				{children}
			</span>
		</Link>
	);
}
