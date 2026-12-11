// Pure rules for group chat (docs/07 § 42). Decided by the pastor
// (Dec 10, 2026):
// - One chat per group. No private messages.
// - In a group with anyone 18 or under, only the group's leaders post
//   (announcements); everyone else in it reads.
// - Admins + staff can read any group's chat (group.chat_oversee). Reading
//   a chat you're not part of is audited, and members are told staff can
//   read chats.
// - Church-wide groups (`everyone`, the prayer group, docs/07 § 49, § 50):
//   any adult can tap Join; people who joined read and post. Anyone 18 or
//   under is left out (children stay protected), so it is never "youth".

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
};

export function chatAccess(input: {
	personId: string | null;
	familyPersonIds: ReadonlySet<string>;
	leaderPersonIds: ReadonlyArray<string>;
	memberPersonIds: ReadonlyArray<string>;
	oversee: boolean;
	youth: boolean;
	/** Church-wide group: adults join it themselves. */
	everyone?: boolean;
	/** This person has a church record and isn't 18 or under. */
	adult?: boolean;
}): ChatAccess {
	const me = input.personId;
	const isLeader = !!me && input.leaderPersonIds.includes(me);
	if (input.everyone) {
		const inIt = !!me && !!input.adult && input.memberPersonIds.includes(me);
		return {
			read: inIt || input.oversee,
			post: inIt,
			moderate: isLeader || input.oversee,
			oversight: !inIt && input.oversee,
			youth: false,
			staff: input.oversee,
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
