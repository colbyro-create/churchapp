// The two halves of Check-ins (docs/07 § 68): running check-ins / counts,
// and the attendance numbers. Same tabs on both pages.
import Link from "next/link";
import { bigTab, bigTabsRow } from "@/components/big-tabs";

export function CheckinsTabs({
	active,
}: {
	active: "checkins" | "attendance";
}) {
	const tab = (key: "checkins" | "attendance", href: string, label: string) => (
		<Link
			href={href}
			aria-current={active === key ? "page" : undefined}
			className={bigTab(active === key)}
		>
			{label}
		</Link>
	);
	return (
		<nav aria-label="Check-ins" className={`${bigTabsRow} print:hidden`}>
			{tab("checkins", "/checkins", "Check-ins")}
			{tab("attendance", "/attendance", "Attendance")}
		</nav>
	);
}
