// Serving in three parts (docs/07 § 63): My schedule, Join a team, and —
// for team leaders — My team.
import Link from "next/link";

export type ServingTab = "schedule" | "join" | "team";

export function ServingTabs({
	active,
	showJoin,
	showTeam,
}: {
	active: ServingTab;
	showJoin: boolean;
	showTeam: boolean;
}) {
	const tabs: { value: ServingTab; label: string; href: string }[] = [
		{ value: "schedule", label: "My schedule", href: "/my/serving" },
		...(showJoin
			? [
					{
						value: "join" as const,
						label: "Join a team",
						href: "/my/serving/join",
					},
				]
			: []),
		...(showTeam
			? [{ value: "team" as const, label: "My team", href: "/my/serving/team" }]
			: []),
	];
	if (tabs.length < 2) return null;
	return (
		<nav
			aria-label="Serving"
			className="flex gap-1 rounded-full bg-black/5 p-1 text-sm dark:bg-white/10"
		>
			{tabs.map((t) => (
				<Link
					key={t.value}
					href={t.href}
					aria-current={active === t.value ? "page" : undefined}
					className={`flex-1 rounded-full px-2 py-2 text-center font-semibold ${
						active === t.value
							? "bg-white text-foreground shadow-sm dark:bg-white/20"
							: "text-muted-foreground"
					}`}
				>
					{t.label}
				</Link>
			))}
		</nav>
	);
}
