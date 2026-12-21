// Home "Jump to" tiles (docs/07 § 117): one tile per section the person may
// open, with a coral number and a short line when something waits there.

import Link from "next/link";
import { SECTIONS } from "./nav-config";
import { badgeLabel } from "./nav-rules";
import type { SectionBadges } from "./section-badges";

export function Launchpad({
	allowed,
	badges,
}: {
	allowed: string[];
	badges: SectionBadges;
}) {
	const items = SECTIONS.filter((s) => allowed.includes(s.key));
	if (items.length < 2) return null;
	return (
		<section aria-labelledby="jump-to" className="flex flex-col gap-3">
			<div className="flex items-baseline justify-between gap-3">
				<h2
					id="jump-to"
					className="font-bold font-heading text-2xl tracking-tight"
				>
					Jump to
				</h2>
				<p className="hidden text-muted-foreground text-sm sm:block">
					Coral numbers are waiting for you
				</p>
			</div>
			<ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
				{items.map(({ key, label, href, icon: Icon, chip, blurb }) => {
					const b = badges[key];
					const n = b?.count ?? 0;
					return (
						<li key={key} className="min-w-0">
							<Link
								href={href}
								className="relative flex h-full min-h-28 flex-col gap-2 rounded-3xl border bg-card p-4 transition hover:border-hc-teal hover:bg-muted/40"
							>
								<span
									className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${chip}`}
								>
									<Icon className="size-6" aria-hidden="true" />
								</span>
								{n ? (
									<span className="absolute top-3 right-3 min-w-7 rounded-full bg-hc-coral px-2 text-center font-bold text-sm text-white leading-7">
										{badgeLabel(n)}
										<span className="sr-only"> waiting</span>
									</span>
								) : null}
								<span className="font-bold font-heading text-lg leading-tight">
									{label}
								</span>
								<span
									className={`text-sm leading-snug ${
										n
											? "font-semibold text-red-700 dark:text-hc-coral"
											: "text-muted-foreground"
									}`}
								>
									{b?.note ?? blurb}
								</span>
							</Link>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
