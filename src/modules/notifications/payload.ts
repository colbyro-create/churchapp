// Pure helpers for notification text (docs/07 § 43). No I/O.

export type PushPayload = {
	title: string;
	body: string;
	/** Where tapping it goes (a path on our site). */
	url: string;
	/** Same tag replaces the older notification instead of stacking. */
	tag?: string;
};

export function clip(text: string, max: number): string {
	const oneLine = text.replace(/\s+/g, " ").trim();
	return oneLine.length <= max ? oneLine : `${oneLine.slice(0, max - 1)}…`;
}

export function chatPayload(input: {
	groupId: string;
	groupName: string;
	authorName: string;
	body: string;
	/** Where tapping goes (default: the group's chat). */
	url?: string;
}): PushPayload {
	return {
		title: clip(input.groupName, 60),
		body: clip(`${input.authorName}: ${input.body}`, 160),
		url: input.url ?? `/my/groups/${input.groupId}/chat`,
		tag: `group-chat-${input.groupId}`,
	};
}

/** A group prayer request: who shared one, never what it says. */
export function groupPrayerPayload(input: {
	groupId: string;
	groupName: string;
	authorName: string;
}): PushPayload {
	return {
		title: clip(input.groupName, 60),
		body: clip(
			`${input.authorName} shared a prayer request. Tap to pray.`,
			160,
		),
		url: `/my/groups/${input.groupId}/prayer`,
		tag: `group-prayer-${input.groupId}`,
	};
}

/** Only our own paths: a notification can never send someone off-site. */
export function safePath(url: string): string {
	return url.startsWith("/") && !url.startsWith("//") ? url : "/my";
}
