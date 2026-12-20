// Sign-up emails (docs/07 § 31). Pure text builders; sending is in actions.

export type EmailEvent = {
	name: string;
	/** e.g. "Saturday, January 16, 2027 · 9:00 – 10:30 AM"; null = no date. */
	when: string | null;
	location: string | null;
	costLabel: string | null;
	instructions: string | null;
	/** The leader's note shown after signing up (docs/07 § 56). */
	confirmationMessage?: string | null;
	/** How to pay (docs/07 § 57). */
	paymentInstructions?: string | null;
	/** Full link to the sign-up page. */
	link: string;
};

function list(names: string[]): string {
	if (names.length <= 1) return names[0] ?? "";
	return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function details(e: EmailEvent): string {
	return [
		e.when ? `When: ${e.when}` : null,
		e.location ? `Where: ${e.location}` : null,
		e.costLabel ? `Cost: ${e.costLabel}` : null,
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
	extra: {
		number?: number | null;
		totalLabel?: string | null;
		/** Waiting for a leader's yes (docs/07 § 114). */
		awaiting?: boolean;
		ticketCode?: string | null;
	} = {},
): { subject: string; text: string } {
	const lines: string[] = [];
	if (extra.number) lines.push(`Registration #${extra.number}`);
	if (extra.awaiting) {
		const all = [...confirmed, ...waitlisted];
		lines.push(
			`We got your registration for ${e.name} (${list(all)}). A leader will look it over and email you once it's approved.`,
		);
		return {
			subject: `Registration received: ${e.name}`,
			text: `${lines.join("\n\n")}\n\n${details(e)}${SIGN_OFF}`,
		};
	}
	if (confirmed.length) {
		lines.push(`You're signed up for ${e.name}: ${list(confirmed)}.`);
	}
	if (waitlisted.length) {
		lines.push(
			`${list(waitlisted)} ${waitlisted.length === 1 ? "is" : "are"} on the waitlist. We'll email you if a spot opens.`,
		);
	}
	if (extra.totalLabel) {
		lines.push(
			`Total: ${extra.totalLabel}. ${e.paymentInstructions || "Pay at the event or the church office."}`,
		);
	}
	if (e.confirmationMessage) lines.push(e.confirmationMessage);
	if (extra.ticketCode && confirmed.length)
		lines.push(ticketLine(extra.ticketCode));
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

function ticketLine(code: string): string {
	return `Your ticket code: ${code.slice(0, 4)}-${code.slice(4)}. Show the QR code on your sign-up page (or say this code) when you check in.`;
}

/** A leader said yes (docs/07 § 114). */
export function approvedEmail(
	e: EmailEvent,
	names: string[],
	ticketCode?: string | null,
): { subject: string; text: string } {
	const lines = [
		`Good news — your registration for ${e.name} is approved: ${list(names)}.`,
	];
	if (e.confirmationMessage) lines.push(e.confirmationMessage);
	if (ticketCode) lines.push(ticketLine(ticketCode));
	return {
		subject: `You're approved: ${e.name}`,
		text: `${lines.join("\n\n")}\n\n${details(e)}${SIGN_OFF}`,
	};
}

/** A leader said no; the note is theirs (docs/07 § 114). */
export function declinedEmail(
	e: EmailEvent,
	note?: string | null,
): { subject: string; text: string } {
	const lines = [
		`Thanks for registering for ${e.name}. We're not able to take this registration.`,
	];
	if (note) lines.push(note);
	lines.push("Questions? Just reply to this email.");
	return {
		subject: `About your registration: ${e.name}`,
		text: `${lines.join("\n\n")}${SIGN_OFF}`,
	};
}
