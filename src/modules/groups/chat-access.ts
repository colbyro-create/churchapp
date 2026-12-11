// Who may do what in a group's chat (docs/07 § 42): loads the group, its
// active members (to spot anyone 18 or under) and the user's family (or,
// for a church-wide group, whether the user is an adult), then
// applies the pure rules in chat-rules.ts.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { familyFor } from "@/modules/registrations/family";
import { type ChatAccess, chatAccess } from "./chat-rules";

export async function loadChatAccess(
	user: AppUser,
	groupId: string,
	now = new Date(),
): Promise<{
	groupName: string;
	churchWide: boolean;
	access: ChatAccess;
} | null> {
	const g = await db.group.findFirst({
		where: { id: groupId, deletedAt: null },
		select: {
			name: true,
			everyone: true,
			members: {
				where: { status: "active", person: { deletedAt: null } },
				select: {
					personId: true,
					role: true,
					person: { select: { birthdate: true } },
				},
			},
		},
	});
	if (!g) return null;
	const family = g.everyone ? [] : await familyFor(user.personId, now);
	const adult = g.everyone
		? await isAdultWithRecord(user.personId, now)
		: false;
	return {
		groupName: g.name,
		churchWide: g.everyone,
		access: chatAccess({
			personId: user.personId,
			familyPersonIds: new Set(family.map((f) => f.id)),
			leaderPersonIds: g.members
				.filter((m) => m.role === "leader")
				.map((m) => m.personId),
			memberPersonIds: g.members.map((m) => m.personId),
			oversee: can(user, "group.chat_oversee"),
			youth: g.members.some((m) => isProtectedMinor(m.person.birthdate, now)),
			everyone: g.everyone,
			adult,
		}),
	};
}

/** Has a live church record and isn't 18 or under (church-wide chats). */
export async function isAdultWithRecord(
	personId: string | null,
	now = new Date(),
): Promise<boolean> {
	if (!personId) return false;
	const p = await db.person.findFirst({
		where: { id: personId, deletedAt: null },
		select: { birthdate: true },
	});
	return !!p && !isProtectedMinor(p.birthdate, now);
}
