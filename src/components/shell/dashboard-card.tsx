import type { LucideIcon } from "lucide-react";
import Link from "next/link";

const TONES = {
	teal: { band: "bg-hc-teal", chip: "bg-hc-teal text-hc-deep" },
	coral: { band: "bg-hc-coral", chip: "bg-hc-coral text-hc-deep" },
	sun: { band: "bg-hc-sun", chip: "bg-hc-sun text-hc-deep" },
	lagoon: { band: "bg-hc-teal-dark", chip: "bg-hc-teal-dark text-white" },
	sage: { band: "bg-hc-sage", chip: "bg-hc-sage text-hc-deep" },
	plum: { band: "bg-hc-plum", chip: "bg-hc-plum text-white" },
	deep: {
		band: "bg-hc-deep dark:bg-hc-sand",
		chip: "bg-hc-deep text-white dark:bg-hc-sand dark:text-hc-deep",
	},
} as const;
export type CardTone = keyof typeof TONES;

/** Rounded Home card: brand color band, icon, title, body, "View more", footer. */
export function DashboardCard({
	title,
	icon: Icon,
	tone,
	href,
	updatedLabel,
	children,
}: {
	title: string;
	icon: LucideIcon;
	tone: CardTone;
	href?: string;
	updatedLabel?: string;
	children: React.ReactNode;
}) {
	return (
		<section className="relative flex flex-col overflow-hidden rounded-3xl border bg-card p-5 pt-6 shadow-sm">
			<span
				aria-hidden="true"
				className={`absolute inset-x-0 top-0 h-1.5 ${TONES[tone].band}`}
			/>
			<div className="flex items-center gap-3">
				<span
					className={`flex size-10 items-center justify-center rounded-2xl ${TONES[tone].chip}`}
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
