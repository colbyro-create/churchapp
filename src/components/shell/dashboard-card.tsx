import type { LucideIcon } from "lucide-react";
import Link from "next/link";

/** Rounded Home card: colored icon, title, body, "View more", "Updated" footer. */
export function DashboardCard({
	title,
	icon: Icon,
	chip,
	href,
	updatedLabel,
	children,
}: {
	title: string;
	icon: LucideIcon;
	chip: string;
	href?: string;
	updatedLabel?: string;
	children: React.ReactNode;
}) {
	return (
		<section className="flex flex-col rounded-3xl border bg-card p-5 shadow-sm">
			<div className="flex items-center gap-3">
				<span
					className={`flex size-10 items-center justify-center rounded-2xl ${chip}`}
				>
					<Icon className="size-5" aria-hidden="true" />
				</span>
				<h2 className="font-bold text-base">{title}</h2>
				{href ? (
					<Link
						href={href}
						className="ml-auto text-primary text-sm underline-offset-4 hover:underline"
					>
						View more
					</Link>
				) : null}
			</div>
			<div className="mt-4 flex-1 text-sm">{children}</div>
			<p className="mt-4 border-t pt-3 text-muted-foreground text-xs">
				{updatedLabel ?? "Updated just now"}
			</p>
		</section>
	);
}

export function EmptyState({ children }: { children: React.ReactNode }) {
	return (
		<p className="rounded-2xl border border-dashed px-4 py-6 text-center text-muted-foreground">
			{children}
		</p>
	);
}
