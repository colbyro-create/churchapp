// Sign-up emails (docs/07 § 31). Pure text builders; sending is in actions.

export type EmailEvent = {
	name: string;
	/** e.g. "Saturday, January 16, 2027 · 9:00 – 10:30 AM" */
	when: string;
	location: string | null;
	costLabel: string | null;
	instructions: string | null;
	/** Full link to the sign-up page. */
	link: string;
};

function list(names: string[]): string {
	if (names.length <= 1) return names[0] ?? "";
	return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function details(e: EmailEvent): string {
	return [
		`When: ${e.when}`,
		e.location ? `Where: ${e.location}` : null,
		e.costLabel ? `Cost: ${e.costLabel} (pay at the event)` : null,
		e.instructions ? `\n${e.instructions}` : null,
		`\nSee or change your sign-up: ${e.link}`,
	]
		.filter(Boolean)
		.join("\n");
}

const SIGN_OFF = "\n\n— Heart City Church";

export function signupEmail(
	e: EmailEvent,
	confirmed: string[],
	waitlisted: string[],
): { subject: string; text: string } {
	const lines: string[] = [];
	if (confirmed.length) {
		lines.push(`You're signed up for ${e.name}: ${list(confirmed)}.`);
	}
	if (waitlisted.length) {
		lines.push(
			`${list(waitlisted)} ${waitlisted.length === 1 ? "is" : "are"} on the waitlist. We'll email you if a spot opens.`,
		);
	}
	return {
		subject: confirmed.length
			? `You're signed up: ${e.name}`
			: `You're on the waitlist: ${e.name}`,
		text: `${lines.join("\n\n")}\n\n${details(e)}${SIGN_OFF}`,
	};
}

export function promotedEmail(
	e: EmailEvent,
	names: string[],
): { subject: string; text: string } {
	return {
		subject: `A spot opened: ${e.name}`,
		text: `Good news — a spot opened and ${list(names)} ${names.length === 1 ? "is" : "are"} now signed up for ${e.name}.\n\n${details(e)}${SIGN_OFF}`,
	};
}
