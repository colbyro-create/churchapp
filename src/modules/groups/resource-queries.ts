// Reading group resources (docs/07 § 41). Who sees them:
// - "Everyone in the group": the group's members, their families' parents,
//   its leaders, and leader-app viewers with Groups access (same as events).
// - "Leaders only": group.lead.
// Nobody outside the group sees any of it.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { isStorageConfigured } from "@/lib/storage/s3";
import { eventAccess } from "./event-access";
import { loadGroupResource } from "./queries";
import { canSeeResource } from "./resources-rules";

export type GroupResourceRow = {
	id: string;
	kind: "link" | "file";
	name: string;
	description: string | null;
	url: string | null;
	fileName: string | null;
	fileSize: number | null;
	visibility: "members" | "leaders";
	createdAt: Date;
	addedBy: string;
};

export async function listGroupResources(
	user: AppUser,
	groupId: string,
): Promise<{
	items: GroupResourceRow[];
	canLead: boolean;
	storageOn: boolean;
} | null> {
	const loaded = await loadGroupResource(groupId);
	if (!loaded) return null;
	const access = await eventAccess(user, loaded.resource);
	if (!access.see) return null;
	const rows = await db.groupResource.findMany({
		where: {
			groupId,
			...(access.lead ? {} : { visibility: "members" as const }),
		},
		orderBy: [{ createdAt: "desc" }],
		take: 200,
		select: {
			id: true,
			kind: true,
			name: true,
			description: true,
			url: true,
			fileName: true,
			fileSize: true,
			visibility: true,
			createdAt: true,
			createdBy: { select: { firstName: true, lastName: true } },
		},
	});
	return {
		items: rows.map((r) => ({
			id: r.id,
			kind: r.kind,
			name: r.name,
			description: r.description,
			url: r.url,
			fileName: r.fileName,
			fileSize: r.fileSize,
			visibility: r.visibility,
			createdAt: r.createdAt,
			addedBy: `${r.createdBy.firstName} ${r.createdBy.lastName}`.trim(),
		})),
		canLead: access.lead,
		storageOn: isStorageConfigured(),
	};
}

/** For the download link: the file's key and name, if this user may have it. */
export async function getResourceFileForDownload(
	user: AppUser,
	resourceId: string,
): Promise<{ key: string; fileName: string } | null> {
	const r = await db.groupResource.findFirst({
		where: { id: resourceId, kind: "file", group: { deletedAt: null } },
		select: {
			groupId: true,
			fileKey: true,
			fileName: true,
			visibility: true,
		},
	});
	if (!r?.fileKey) return null;
	const loaded = await loadGroupResource(r.groupId);
	if (!loaded) return null;
	const access = await eventAccess(user, loaded.resource);
	if (!canSeeResource(r.visibility, access)) return null;
	return { key: r.fileKey, fileName: r.fileName ?? "file" };
}
