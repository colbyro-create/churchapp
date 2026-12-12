// The two halves of Check-ins (docs/07 § 68): running check-ins / counts,
// and the attendance numbers. Same tabs on both pages.
import Link from "next/link";

export function CheckinsTabs({
	active,
}: {
	active: "checkins" | "attendance";
}) {
	const tab = (key: "checkins" | "attendance", href: string, label: string) => (
		<Link
			href={href}
			aria-current={active === key ? "page" : undefined}
			className={`rounded-full px-4 py-1.5 font-semibold text-sm transition ${
				active === key
					? "bg-foreground text-background"
					: "text-muted-foreground hover:bg-muted hover:text-foreground"
			}`}
		>
			{label}
		</Link>
	);
	return (
		<nav
			aria-label="Check-ins"
			className="flex w-fit gap-1 rounded-full border bg-card p-1 print:hidden"
		>
			{tab("checkins", "/checkins", "Check-ins")}
			{tab("attendance", "/attendance", "Attendance")}
		</nav>
	);
}
