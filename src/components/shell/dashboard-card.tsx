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

/**
 * Big Home card (docs/07 § 74): brand color band, large icon + title, easy
 * to read body, a big "View more" link and the updated time. Sized so it's
 * easy to see and tap on an iPad.
 */
export function DashboardCard({
	title,
	icon: Icon,
	tone,
	href,
	moreLabel = "View more",
	updatedLabel,
	children,
}: {
	title: string;
	icon: LucideIcon;
	tone: CardTone;
	href?: string;
	moreLabel?: string;
	updatedLabel?: string;
	children: React.ReactNode;
}) {
	return (
		<section className="@container relative flex min-h-[19rem] flex-col overflow-hidden rounded-3xl border bg-card p-6 pt-7 shadow-sm sm:min-h-[22rem] sm:p-7 sm:pt-8">
			<span
				aria-hidden="true"
				className={`absolute inset-x-0 top-0 h-2 ${TONES[tone].band}`}
			/>
			<div className="flex items-center gap-3">
				<span
					className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ${TONES[tone].chip}`}
				>
					<Icon className="size-6" aria-hidden="true" />
				</span>
				<h2 className="font-extrabold font-heading text-xl tracking-tight sm:text-2xl">
					{title}
				</h2>
			</div>
			<div className="mt-5 flex-1 text-base">{children}</div>
			{href ? (
				<Link
					href={href}
					className="mt-5 inline-flex min-h-11 w-fit items-center font-semibold text-base text-hc-accent underline-offset-4 hover:underline"
				>
					{moreLabel}
				</Link>
			) : null}
			<p className="mt-3 border-t pt-3 text-muted-foreground text-sm">
				{updatedLabel ?? "Updated just now"}
			</p>
		</section>
	);
}

export function EmptyState({ children }: { children: React.ReactNode }) {
	return (
		<p className="flex h-full min-h-40 items-center justify-center rounded-2xl border border-dashed px-5 py-8 text-center text-base text-muted-foreground">
			{children}
		</p>
	);
}

function initialsOf(name: string): string {
	const parts = name.trim().split(/\s+/);
	const first = parts[0]?.[0] ?? "";
	const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
	return (first + last).toUpperCase() || "?";
}

/** Two columns of people with a round initials badge, when the card is wide. */
export function PersonGrid({ children }: { children: React.ReactNode }) {
	return <ul className="grid gap-x-4 gap-y-1 @md:grid-cols-2">{children}</ul>;
}

/** One person: big round initials, name, and a small line under it. */
export function PersonRow({
	href,
	name,
	sub,
}: {
	href: string;
	name: string;
	sub?: string;
}) {
	return (
		<li>
			<Link
				href={href}
				className="-mx-2 flex min-h-14 items-center gap-3 rounded-2xl px-2 py-1.5 hover:bg-muted/60"
			>
				<span
					aria-hidden="true"
					className="flex size-12 shrink-0 items-center justify-center rounded-full bg-muted font-semibold text-base text-muted-foreground"
				>
					{initialsOf(name)}
				</span>
				<span className="min-w-0">
					<span className="block truncate font-semibold text-base">{name}</span>
					{sub ? (
						<span className="block truncate text-muted-foreground text-sm">
							{sub}
						</span>
					) : null}
				</span>
			</Link>
		</li>
	);
}
