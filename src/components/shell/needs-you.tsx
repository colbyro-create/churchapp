import { CheckCircle2, type LucideIcon } from "lucide-react";
import Link from "next/link";

export type NeedsYouItem = {
	key: string;
	href: string;
	icon: LucideIcon;
	count: number;
	label: string;
	/** Short extra note, e.g. "1 overdue". */
	note?: string;
	/** Coral when something is late; otherwise teal. */
	urgent?: boolean;
};

/**
 * "Needs you today" strip on the leader Home (docs/07 § 100): one big tile per
 * list that has something waiting, instead of a tall card per number. Only
 * items with a count show; when nothing waits, a short "all caught up" line.
 */
export function NeedsYou({ items }: { items: NeedsYouItem[] }) {
	const waiting = items.filter((i) => i.count > 0);
	if (waiting.length === 0) {
		return (
			<p className="flex items-center gap-3 rounded-3xl border bg-card px-5 py-4 font-semibold text-lg">
				<CheckCircle2 className="size-6 text-hc-accent" aria-hidden="true" />
				You&rsquo;re all caught up.
			</p>
		);
	}
	return (
		<section aria-labelledby="needs-you" className="flex flex-col gap-3">
			<h2
				id="needs-you"
				className="font-bold font-heading text-2xl tracking-tight"
			>
				Needs you today
			</h2>
			<ul className="grid grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
				{waiting.map(
					({ key, href, icon: Icon, count, label, note, urgent }) => (
						<li key={key} className="min-w-0">
							<Link
								href={href}
								className="flex h-full min-h-28 flex-col justify-between gap-3 rounded-3xl border bg-card p-4 transition hover:border-hc-teal hover:bg-muted/40"
							>
								<span className="flex items-center justify-between gap-2">
									<span
										className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${
											urgent
												? "bg-hc-coral text-hc-deep"
												: "bg-hc-teal text-hc-deep"
										}`}
									>
										<Icon className="size-6" aria-hidden="true" />
									</span>
									<span className="font-extrabold font-heading text-4xl tabular-nums">
										{count}
									</span>
								</span>
								<span className="min-w-0">
									<span className="block font-semibold text-base leading-snug">
										{label}
									</span>
									{note ? (
										<span
											className={`block text-sm ${urgent ? "font-semibold text-red-700 dark:text-hc-coral" : "text-muted-foreground"}`}
										>
											{note}
										</span>
									) : null}
								</span>
							</Link>
						</li>
					),
				)}
			</ul>
		</section>
	);
}
