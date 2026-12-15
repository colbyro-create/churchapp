// Weekly staff email (docs/07 § 102): pure rules + the email's words.
// Counts only for anything sensitive — never prayer request text, and
// children are counted, never named.

/** Monday of `now`'s week in `timezone`, "YYYY-MM-DD", and whether today is it. */
export function digestWeek(
	now: Date,
	timezone: string,
): { weekKey: string; isMonday: boolean } {
	const ymd = new Intl.DateTimeFormat("en-CA", {
		timeZone: timezone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(now);
	const [y, m, d] = ymd.split("-").map(Number);
	const day = new Date(Date.UTC(y, m - 1, d));
	const dow = day.getUTCDay(); // 0 Sun … 6 Sat
	const back = (dow + 6) % 7; // days since Monday
	day.setUTCDate(day.getUTCDate() - back);
	return { weekKey: day.toISOString().slice(0, 10), isMonday: dow === 1 };
}

export type DigestData = {
	newPeople: { adults: string[]; adultCount: number; children: number };
	plans: {
		title: string;
		when: string;
		waiting: number;
		declined: number;
		people: number;
	}[];
	unplannedSundays: string[];
	signups: { name: string; count: number }[];
	waiting: {
		prayer: number;
		forms: number;
		approvals: number;
		facility: number;
		overdueTasks: number;
	};
};

const plural = (n: number, one: string, many = `${one}s`) =>
	`${n} ${n === 1 ? one : many}`;

/** The email's subject and plain text. */
export function digestEmail(
	data: DigestData,
	origin: string,
): { subject: string; text: string } {
	const lines: string[] = ["Good morning! Here's the week at Heart City.", ""];

	const np = data.newPeople;
	const totalNew = np.adultCount + np.children;
	lines.push(`NEW PEOPLE (last 7 days): ${totalNew}`);
	if (np.adults.length) {
		lines.push(...np.adults.map((n) => `  • ${n}`));
		if (np.adultCount > np.adults.length) {
			lines.push(`  • and ${np.adultCount - np.adults.length} more`);
		}
	}
	if (np.children)
		lines.push(`  • ${plural(np.children, "child", "children")}`);
	lines.push("");

	lines.push("SERVICES THIS WEEK");
	if (data.plans.length === 0) lines.push("  • None planned");
	for (const p of data.plans) {
		const chase = [
			p.waiting ? `${p.waiting} waiting` : null,
			p.declined ? `${p.declined} said no` : null,
		].filter(Boolean);
		lines.push(
			`  • ${p.title}, ${p.when}: ${plural(p.people, "person", "people")} scheduled${chase.length ? ` (${chase.join(", ")})` : ""}`,
		);
	}
	if (data.unplannedSundays.length) {
		lines.push(
			`  • ${plural(data.unplannedSundays.length, "Sunday")} in the next 4 weeks with no plan: ${data.unplannedSundays.join(", ")}`,
		);
	}
	lines.push("");

	lines.push("SIGN-UPS (last 7 days)");
	if (data.signups.length === 0) lines.push("  • None");
	for (const s of data.signups) lines.push(`  • ${s.name}: ${s.count}`);
	lines.push("");

	const w = data.waiting;
	const waiting = [
		w.prayer ? plural(w.prayer, "prayer request") : null,
		w.forms ? plural(w.forms, "form response") : null,
		w.approvals ? `${plural(w.approvals, "event", "events")} to approve` : null,
		w.facility ? plural(w.facility, "building request") : null,
		w.overdueTasks ? plural(w.overdueTasks, "overdue follow-up task") : null,
	].filter((x): x is string => x !== null);
	lines.push("WAITING ON SOMEONE");
	lines.push(
		...(waiting.length
			? waiting.map((x) => `  • ${x}`)
			: ["  • Nothing — all caught up"]),
	);
	lines.push(
		"",
		`Open the leader app: ${origin}/`,
		"",
		"— Heart City Church app",
	);

	return {
		subject: `This week at Heart City: ${plural(totalNew, "new person", "new people")}, ${plural(
			data.signups.reduce((n, s) => n + s.count, 0),
			"sign-up",
		)}`,
		text: lines.join("\n"),
	};
}
