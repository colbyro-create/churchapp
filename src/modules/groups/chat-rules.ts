// Pure rules for group chat (docs/07 § 42). Decided by the pastor
// (Dec 10, 2026):
// - One chat per group. No private messages.
// - In a group with anyone 18 or under, only the group's leaders post
//   (announcements); everyone else in it reads.
// - Admins + staff can read any group's chat (group.chat_oversee). Reading
//   a chat you're not part of is audited, and members are told staff can
//   read chats.
// - Church-wide groups (`everyone`, Heart City Prayer, docs/07 §§ 49, 160):
//   a message board, not a group. Any adult with a church record reads,
//   posts and taps 🙏 without joining; "joined" only means they get alerts.
//   Anyone 18 or under is left out (children stay protected).

export const MAX_MESSAGE_LENGTH = 2000;

export type ChatAccess = {
	/** Can open the chat. */
	read: boolean;
	/** Can post a message. */
	post: boolean;
	/** Can remove other people's messages. */
	moderate: boolean;
	/** Reading only because of staff oversight (gets audited). */
	oversight: boolean;
	/** Group has someone 18 or under: leaders-only posting. */
	youth: boolean;
	/** Church staff (admin/staff): see removed text and reports. */
	staff: boolean;
	/**
	 * Can react (👍 ❤️ 🙏 🎉) and vote in polls (docs/07 § 115): anyone who
	 * can post, plus the people in a youth group (students tap reactions
	 * and vote; they still can't post). Parents reading along and staff
	 * reading for oversight don't.
	 */
	react: boolean;
};

export function chatAccess(input: {
	personId: string | null;
	familyPersonIds: ReadonlySet<string>;
	leaderPersonIds: ReadonlyArray<string>;
	memberPersonIds: ReadonlyArray<string>;
	oversee: boolean;
	youth: boolean;
	/** Church-wide board: every adult with a record takes part. */
	everyone?: boolean;
	/** This person has a church record and isn't 18 or under. */
	adult?: boolean;
}): ChatAccess {
	const me = input.personId;
	const isLeader = !!me && input.leaderPersonIds.includes(me);
	if (input.everyone) {
		const inIt = !!me && !!input.adult;
		return {
			read: inIt || input.oversee,
			post: inIt,
			moderate: isLeader || input.oversee,
			oversight: !inIt && input.oversee,
			youth: false,
			staff: input.oversee,
			react: inIt,
		};
	}
	const inGroup = !!me && input.memberPersonIds.includes(me);
	// A parent whose child is in the group reads along.
	const family = input.memberPersonIds.some((p) =>
		input.familyPersonIds.has(p),
	);
	const insider = isLeader || inGroup || family;
	return {
		read: insider || input.oversee,
		post: isLeader || (inGroup && !input.youth),
		moderate: isLeader || input.oversee,
		oversight: !insider && input.oversee,
		youth: input.youth,
		staff: input.oversee,
		react: isLeader || inGroup,
	};
}

/** Can this person remove this message? Their own, or as a moderator. */
export function canRemoveMessage(
	access: ChatAccess,
	message: { authorUserId: string },
	userId: string,
): boolean {
	return access.moderate || (access.read && message.authorUserId === userId);
}

// ─── Chat extras (docs/07 § 115) ───────────────────────────────────────────

/** The only reactions offered. */
export const REACTIONS = ["👍", "❤️", "🙏", "🎉"] as const;
export type Reaction = (typeof REACTIONS)[number];
export const isReaction = (v: string): v is Reaction =>
	(REACTIONS as readonly string[]).includes(v);

export const POLL_QUESTION_MAX = 200;
export const POLL_OPTION_MAX = 80;
export const POLL_MIN_OPTIONS = 2;
export const POLL_MAX_OPTIONS = 6;

/**
 * Tidy a poll's answers: trimmed, blanks and repeats (any case) dropped.
 * Returns a problem in plain words, or the answers to save.
 */
export function cleanPollOptions(
	raw: ReadonlyArray<string>,
): { ok: true; options: string[] } | { ok: false; message: string } {
	const seen = new Set<string>();
	const options: string[] = [];
	for (const r of raw) {
		const v = r.replace(/\s+/g, " ").trim();
		if (!v) continue;
		if (v.length > POLL_OPTION_MAX) {
			return {
				ok: false,
				message: `Answers can be up to ${POLL_OPTION_MAX} characters.`,
			};
		}
		const k = v.toLowerCase();
		if (seen.has(k)) continue;
		seen.add(k);
		options.push(v);
	}
	if (options.length < POLL_MIN_OPTIONS) {
		return { ok: false, message: "Give at least two different answers." };
	}
	if (options.length > POLL_MAX_OPTIONS) {
		return {
			ok: false,
			message: `A poll can have up to ${POLL_MAX_OPTIONS} answers.`,
		};
	}
	return { ok: true, options };
}

/** Which of the picked answers count (one only unless `multiple`). */
export function pickedOptions(
	picked: ReadonlyArray<string>,
	optionIds: ReadonlyArray<string>,
	multiple: boolean,
): string[] {
	const valid = [...new Set(picked)].filter((id) => optionIds.includes(id));
	return multiple ? valid : valid.slice(0, 1);
}

export type PollResult = {
	id: string;
	label: string;
	votes: number;
	/** Whole-number share of voters, 0–100. */
	percent: number;
	mine: boolean;
};

/** Counts per answer, and how many people voted (not how many votes). */
export function pollResults(
	options: ReadonlyArray<{ id: string; label: string }>,
	votes: ReadonlyArray<{ optionId: string; userId: string }>,
	userId: string,
): { options: PollResult[]; voters: number; voted: boolean } {
	const voters = new Set(votes.map((v) => v.userId)).size;
	return {
		voters,
		voted: votes.some((v) => v.userId === userId),
		options: options.map((o) => {
			const mine = votes.filter((v) => v.optionId === o.id);
			return {
				id: o.id,
				label: o.label,
				votes: mine.length,
				percent: voters ? Math.round((mine.length / voters) * 100) : 0,
				mine: mine.some((v) => v.userId === userId),
			};
		}),
	};
}

/** Reaction chips under a message, in the fixed order. */
export function reactionSummary(
	rows: ReadonlyArray<{ emoji: string; userId: string }>,
	userId: string,
): { emoji: Reaction; count: number; mine: boolean }[] {
	return REACTIONS.map((emoji) => {
		const these = rows.filter((r) => r.emoji === emoji);
		return {
			emoji,
			count: these.length,
			mine: these.some((r) => r.userId === userId),
		};
	}).filter((r) => r.count > 0);
}

/** Chat photos: JPEGs the phone shrinks first, kept per group. */
export const MAX_CHAT_PHOTO_BYTES = 5 * 1024 * 1024;
export const chatPhotoKey = (groupId: string, uuid: string) =>
	`group-chat/${groupId}/${uuid}.jpg`;
export function isChatPhotoKey(key: string, groupId: string): boolean {
	const prefix = `group-chat/${groupId}/`;
	return (
		key.startsWith(prefix) &&
		/^[0-9a-f-]{36}\.jpg$/.test(key.slice(prefix.length))
	);
}

/** Group prayer requests: same people who can post share them. */
export const MAX_PRAYER_LENGTH = 1000;
export const MAX_ANSWER_NOTE = 300;

/** Mark answered / remove: the person who shared it, or a moderator. */
export function canChangePrayer(
	access: ChatAccess,
	request: { authorUserId: string },
	userId: string,
): boolean {
	return access.moderate || (access.read && request.authorUserId === userId);
}
