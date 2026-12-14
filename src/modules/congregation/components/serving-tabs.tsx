// Serving's three big tiles (docs/07 § 88): Join a team (everyone),
// My schedule, and Leaders (locked unless you lead a team, or are staff).
import { Check, Lock, Plus, Star } from "lucide-react";
import Link from "next/link";

export type ServingTab = "join" | "schedule" | "team";

const TILES = [
	{
		value: "join",
		label: "Join a team",
		href: "/my/serving/join",
		Icon: Plus,
		chip: "bg-hc-coral text-white",
	},
	{
		value: "schedule",
		label: "My schedule",
		href: "/my/serving",
		Icon: Check,
		chip: "bg-hc-teal text-white",
	},
	{
		value: "team",
		label: "Leaders",
		href: "/my/serving/team",
		Icon: Star,
		chip: "bg-hc-sun text-hc-deep",
	},
] as const;

export function ServingTabs({
	active,
	leaders,
}: {
	active: ServingTab;
	/** Leaders tile unlocked (team leaders, staff, admins). */
	leaders: boolean;
}) {
	return (
		<nav aria-label="Serving" className="grid grid-cols-3 gap-2 sm:gap-3">
			{TILES.map((t) => {
				const on = active === t.value;
				const locked = t.value === "team" && !leaders;
				return (
					<Link
						key={t.value}
						href={t.href}
						aria-current={on ? "page" : undefined}
						className={`relative flex flex-col items-start gap-3 rounded-3xl p-3 text-left font-bold font-heading leading-tight transition-colors sm:p-4 ${
							on
								? "bg-hc-deep text-white shadow-md dark:bg-hc-teal-dark"
								: "hc-card text-foreground"
						}`}
					>
						<span
							aria-hidden="true"
							className={`grid size-10 place-items-center rounded-2xl ${t.chip}`}
						>
							<t.Icon className="size-5" strokeWidth={3} />
						</span>
						<span className="text-[0.95rem] sm:text-base">{t.label}</span>
						{locked ? (
							<Lock
								className={`absolute top-3 right-3 size-4 ${on ? "text-white/70" : "text-muted-foreground"}`}
								aria-label="Leaders only"
							/>
						) : null}
					</Link>
				);
			})}
		</nav>
	);
}

/** Page title shared by the three Serving pages. */
export function ServingHeader({ sub }: { sub?: string }) {
	return (
		<header>
			<h1 className="font-extrabold font-heading text-3xl tracking-tight">
				Serving
			</h1>
			{sub ? <p className="text-muted-foreground text-sm">{sub}</p> : null}
		</header>
	);
}
