// Group automations (docs/07 § 44): the words of the welcome and the
// "someone asked to join" alert. Pure — no I/O.

import type { PushPayload } from "@/modules/notifications/payload";
import { clip } from "@/modules/notifications/payload";

export type WelcomeInput = {
	groupId: string;
	groupName: string;
	/** The leaders' own note (may be empty). */
	message: string | null;
	scheduleText: string | null;
	locationType: "physical" | "virtual";
	location: string | null;
	address: string | null;
	virtualUrl: string | null;
	/** Set when a child joined: the note goes to their parents. */
	childName?: string;
	origin: string;
};

export function whereText(
	w: Pick<WelcomeInput, "locationType" | "location" | "address" | "virtualUrl">,
): string | null {
	if (w.locationType === "virtual") {
		return w.virtualUrl ? `Online: ${w.virtualUrl}` : "Online";
	}
	const parts = [w.location, w.address].filter((p): p is string => !!p?.trim());
	return parts.length ? parts.join(", ") : null;
}

export function welcomeEmail(w: WelcomeInput): {
	subject: string;
	text: string;
} {
	const subject = w.childName
		? `${w.childName} joined ${w.groupName}`
		: `Welcome to ${w.groupName}`;
	const lines = [
		w.childName
			? `${w.childName} is now in ${w.groupName}.`
			: `Welcome to ${w.groupName}! We're glad you're here.`,
	];
	if (w.message?.trim()) lines.push("", w.message.trim());
	const where = whereText(w);
	if (w.scheduleText || where) lines.push("");
	if (w.scheduleText) lines.push(`When: ${w.scheduleText}`);
	if (where) lines.push(`Where: ${where}`);
	lines.push(
		"",
		`See the group: ${w.origin}/my/groups/${w.groupId}`,
		"",
		"— Heart City Church",
	);
	return { subject, text: lines.join("\n") };
}

export function welcomePayload(w: WelcomeInput): PushPayload {
	const lead = w.childName
		? `${w.childName} is now in the group.`
		: "Welcome! You're in.";
	const extra = w.message?.trim() || w.scheduleText || "";
	return {
		title: clip(w.groupName, 60),
		body: clip(extra ? `${lead} ${extra}` : lead, 160),
		url: `/my/groups/${w.groupId}`,
		tag: `group-welcome-${w.groupId}`,
	};
}

function andList(items: string[]): string {
	if (items.length <= 1) return items[0] ?? "";
	return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * "Sam Lee asked to join", "Sam Lee asked to join with Ann Lee and 1 child",
 * "Sam Lee asked for 2 children to join". Children are never named: a
 * group's own leaders may not see them (docs/07 § 37), so they're counted.
 */
export function requestLine(input: {
	requester: string;
	includesSelf: boolean;
	otherAdults: string[];
	childCount: number;
	/** Name the group in the sentence (emails); left out under a group title. */
	groupName?: string;
}): string {
	const kids =
		input.childCount === 0
			? []
			: [input.childCount === 1 ? "1 child" : `${input.childCount} children`];
	const others = [...input.otherAdults, ...kids];
	const join = input.groupName ? `join ${input.groupName}` : "join";
	if (input.includesSelf) {
		return others.length
			? `${input.requester} asked to ${join} with ${andList(others)}`
			: `${input.requester} asked to ${join}`;
	}
	return `${input.requester} asked for ${andList(others) || "someone"} to ${join}`;
}

export function requestEmail(input: {
	groupId: string;
	groupName: string;
	/** requestLine(...) with the group named. */
	line: string;
	origin: string;
}): { subject: string; text: string } {
	return {
		subject: `New request to join ${input.groupName}`,
		text: [
			`${input.line}.`,
			"",
			`Approve or turn down the request here: ${input.origin}/my/groups/${input.groupId}`,
			"",
			"— Heart City Church",
		].join("\n"),
	};
}

export function requestPayload(input: {
	groupId: string;
	groupName: string;
	line: string;
}): PushPayload {
	return {
		title: clip(input.groupName, 60),
		body: clip(`${input.line}. Tap to approve or turn down.`, 160),
		url: `/my/groups/${input.groupId}`,
		tag: `group-request-${input.groupId}`,
	};
}
