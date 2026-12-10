// Group resources: files and links (docs/07 § 41).
// - group.lead (a group's own leader, or Groups edit/manage, admin, staff):
//   add, change and remove resources.
// - Seeing them: see resource-queries.ts.
// Files go straight from the browser to private storage with a signed
// link (startResourceUpload), then saveResourceFile checks the stored
// object's size and type before the row is written. Only object keys are
// stored — never file URLs.

"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { type ActionResult, toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import {
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import { type AppUser, getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
	deleteObject,
	headObject,
	isStorageConfigured,
	signUpload,
} from "@/lib/storage/s3";
import { loadGroupResource } from "./queries";
import {
	checkResourceFile,
	extensionOf,
	isKeyForGroup,
	MAX_RESOURCE_BYTES,
	RESOURCE_TYPES,
	resourceKey,
} from "./resources-rules";
import {
	resourceIdSchema,
	resourceSchema,
	saveFileSchema,
	startUploadSchema,
} from "./schema";

type Storage = {
	sign: typeof signUpload;
	head: typeof headObject;
	remove: typeof deleteObject;
	configured: () => boolean;
};
const realStorage: Storage = {
	sign: signUpload,
	head: headObject,
	remove: deleteObject,
	configured: isStorageConfigured,
};

async function leadGroup(user: AppUser, groupId: string) {
	const loaded = await loadGroupResource(groupId);
	if (!loaded) throw new NotFoundError("Group", groupId);
	requirePermission(user, "group.lead", loaded.resource);
	return loaded;
}

async function requireResource(resourceId: string) {
	const r = await db.groupResource.findFirst({
		where: { id: resourceId, group: { deletedAt: null } },
		select: { id: true, groupId: true, kind: true, name: true, fileKey: true },
	});
	if (!r) throw new NotFoundError("GroupResource", resourceId);
	return r;
}

/** Add a link, or change a resource's name, description, who sees it (and a link's address). */
export async function _saveResource(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = resourceSchema.parse(input);
	await leadGroup(user, f.groupId);
	const details = {
		name: f.name,
		description: f.description ?? null,
		visibility: f.visibility,
	};
	return db.$transaction(async (tx) => {
		let id: string;
		if (f.id) {
			const existing = await tx.groupResource.findFirst({
				where: { id: f.id, groupId: f.groupId },
				select: { kind: true },
			});
			if (!existing) throw new NotFoundError("GroupResource", f.id);
			if (existing.kind === "link" && !f.url) {
				throw new ValidationError("Paste the link.", [
					{ path: ["url"], message: "Paste the link." },
				]);
			}
			await tx.groupResource.update({
				where: { id: f.id },
				data: {
					...details,
					...(existing.kind === "link" ? { url: f.url } : {}),
				},
			});
			id = f.id;
		} else {
			if (!f.url) {
				throw new ValidationError("Paste the link.", [
					{ path: ["url"], message: "Paste the link." },
				]);
			}
			({ id } = await tx.groupResource.create({
				data: {
					...details,
					groupId: f.groupId,
					kind: "link",
					url: f.url,
					createdByUserId: user.id,
				},
				select: { id: true },
			}));
		}
		await audit(
			{
				actorUserId: user.id,
				action: f.id ? "group.resource_updated" : "group.resource_added",
				entityType: "Group",
				entityId: f.groupId,
				metadata: { resourceId: id, name: f.name },
			},
			tx,
		);
		return { id };
	});
}

/** Step 1 of a file: check it and hand back a signed upload link. */
export async function _startResourceUpload(
	user: AppUser,
	input: unknown,
	storage: Storage = realStorage,
): Promise<{ key: string; uploadUrl: string; contentType: string }> {
	const f = startUploadSchema.parse(input);
	await leadGroup(user, f.groupId);
	if (!storage.configured()) {
		throw new ForbiddenError("File storage isn't set up yet.");
	}
	const check = checkResourceFile(f.fileName, f.size);
	if (!check.ok) throw new ValidationError(check.message, []);
	const key = resourceKey(f.groupId, randomUUID(), check.ext);
	const uploadUrl = await storage.sign(key, check.contentType, f.size);
	return { key, uploadUrl, contentType: check.contentType };
}

/** Step 2 of a file: it's in storage — check it, then save the row. */
export async function _saveResourceFile(
	user: AppUser,
	input: unknown,
	storage: Storage = realStorage,
): Promise<{ id: string }> {
	const f = saveFileSchema.parse(input);
	await leadGroup(user, f.groupId);
	if (!isKeyForGroup(f.key, f.groupId)) {
		throw new ValidationError("That upload didn't work. Try again.", []);
	}
	const expectedType = RESOURCE_TYPES[extensionOf(f.key)];
	const stored = await storage.head(f.key);
	if (
		!stored ||
		stored.size <= 0 ||
		stored.size > MAX_RESOURCE_BYTES ||
		stored.contentType !== expectedType
	) {
		if (stored) await storage.remove(f.key);
		throw new ValidationError("That upload didn't work. Try again.", []);
	}
	if (await db.groupResource.findFirst({ where: { fileKey: f.key } })) {
		throw new ValidationError("That file was already added.", []);
	}
	return db.$transaction(async (tx) => {
		const { id } = await tx.groupResource.create({
			data: {
				groupId: f.groupId,
				kind: "file",
				name: f.name,
				description: f.description ?? null,
				visibility: f.visibility,
				fileKey: f.key,
				fileName: f.fileName,
				fileType: expectedType,
				fileSize: stored.size,
				createdByUserId: user.id,
			},
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.resource_added",
				entityType: "Group",
				entityId: f.groupId,
				metadata: { resourceId: id, name: f.name, file: true },
			},
			tx,
		);
		return { id };
	});
}

/** Remove a resource (and its file from storage). */
export async function _deleteResource(
	user: AppUser,
	input: unknown,
	storage: Storage = realStorage,
): Promise<{ groupId: string }> {
	const { resourceId } = resourceIdSchema.parse(input);
	const r = await requireResource(resourceId);
	await leadGroup(user, r.groupId);
	await db.$transaction(async (tx) => {
		await tx.groupResource.delete({ where: { id: r.id } });
		await audit(
			{
				actorUserId: user.id,
				action: "group.resource_deleted",
				entityType: "Group",
				entityId: r.groupId,
				metadata: { resourceId: r.id, name: r.name },
			},
			tx,
		);
	});
	if (r.fileKey) await storage.remove(r.fileKey);
	return { groupId: r.groupId };
}

// ─── Wrappers ──────────────────────────────────────────────────────────────

function refresh() {
	revalidatePath("/groups", "layout");
	revalidatePath("/my", "layout");
}

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

export type ResourceFormState = {
	error?: string;
	field?: string;
	attempt: number;
	saved?: number;
};

function failure(err: unknown, prev: ResourceFormState): ResourceFormState {
	const e = toActionError(err);
	if (e.error.code === "UNKNOWN") throw err;
	const issue = e.error.issues?.[0];
	return {
		error: issue?.message ?? e.error.message,
		field: issue?.path?.[0]?.toString(),
		attempt: (prev?.attempt ?? 0) + 1,
	};
}

export async function saveResourceFormAction(
	prev: ResourceFormState,
	formData: FormData,
): Promise<ResourceFormState> {
	const user = await getCurrentUser();
	try {
		await _saveResource(user, {
			groupId: str(formData, "groupId"),
			id: str(formData, "id"),
			name: str(formData, "name"),
			description: str(formData, "description"),
			visibility: str(formData, "visibility"),
			url: str(formData, "url"),
		});
	} catch (err) {
		return failure(err, prev);
	}
	refresh();
	return { attempt: prev.attempt + 1, saved: Date.now() };
}

export async function startResourceUploadAction(input: {
	groupId: string;
	fileName: string;
	size: number;
}): Promise<
	ActionResult<{ key: string; uploadUrl: string; contentType: string }>
> {
	try {
		const user = await getCurrentUser();
		return { ok: true, data: await _startResourceUpload(user, input) };
	} catch (err) {
		return toActionError(err);
	}
}

export async function saveResourceFileAction(input: {
	groupId: string;
	key: string;
	fileName: string;
	name: string;
	description: string;
	visibility: string;
}): Promise<ActionResult<{ id: string }>> {
	try {
		const user = await getCurrentUser();
		const data = await _saveResourceFile(user, input);
		refresh();
		return { ok: true, data };
	} catch (err) {
		return toActionError(err);
	}
}

export async function deleteResourceFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _deleteResource(user, { resourceId: str(formData, "resourceId") });
	refresh();
}
