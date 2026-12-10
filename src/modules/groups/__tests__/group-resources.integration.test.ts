// Group resources (files and links) against a real database (docs/07 § 41).
// Storage is faked: what matters here is who may do what and what's checked.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ZodError } from "zod";
import {
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _addGroupMember, _createGroup } from "../actions";
import {
	_deleteResource,
	_saveResource,
	_saveResourceFile,
	_startResourceUpload,
} from "../resource-actions";
import {
	getResourceFileForDownload,
	listGroupResources,
} from "../resource-queries";

const today = new Date("2026-12-10T12:00:00Z");
const base = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "t@d",
	campusId: "seed-campus-main",
};
const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};
const mike: AppUser = { ...member, id: "u-mike", personId: "seed-person-mike" };
const pat: AppUser = { ...member, id: "u-pat", personId: "seed-person-pat" };

/** Fake storage: remembers what was "uploaded" and removed. */
function fakeStorage() {
	const objects = new Map<string, { size: number; contentType: string }>();
	const removed: string[] = [];
	return {
		objects,
		removed,
		storage: {
			configured: () => true,
			sign: async (key: string) => `https://storage.test/${key}?sig=1`,
			head: async (key: string) => objects.get(key) ?? null,
			remove: async (key: string) => {
				removed.push(key);
				objects.delete(key);
			},
		},
	};
}

let groupId: string;

/** A group led by Pat with Mike as a member. */
beforeEach(async () => {
	await resetTestDb();
	for (const [id, email] of [
		["u-mike", "mike@test.local"],
		["u-pat", "pat@test.local"],
	]) {
		await db.user.create({
			data: { id, email, firstName: "T", lastName: "U", role: "member" },
		});
	}
	({ id: groupId } = await _createGroup(admin, {
		name: "Tuesday Small Group",
		joinMode: "request",
	}));
	await _addGroupMember(
		admin,
		{ groupId, personId: "seed-person-pat", role: "leader" },
		today,
	);
	await _addGroupMember(
		admin,
		{ groupId, personId: "seed-person-mike" },
		today,
	);
});
afterAll(disconnectTestDb);

const link = (over: Record<string, unknown> = {}) => ({
	groupId,
	name: "Sign-up sheet",
	url: "https://example.com/signup",
	...over,
});

describe("links", () => {
	it("the group's leader adds links (audited); members and outsiders can't", async () => {
		await _saveResource(pat, link());
		expect(
			await db.auditLog.count({
				where: { action: "group.resource_added", entityId: groupId },
			}),
		).toBe(1);
		await expect(_saveResource(mike, link())).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(_saveResource(member, link())).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});

	it("only https links", async () => {
		await expect(
			_saveResource(pat, link({ url: "http://example.com" })),
		).rejects.toBeInstanceOf(ZodError);
		await expect(
			_saveResource(pat, link({ url: "javascript:alert(1)" })),
		).rejects.toBeInstanceOf(ZodError);
	});

	it("leaders-only items stay with the leaders; outsiders see nothing", async () => {
		await _saveResource(pat, link());
		await _saveResource(
			pat,
			link({ name: "Leader notes", visibility: "leaders" }),
		);
		expect((await listGroupResources(pat, groupId))?.items).toHaveLength(2);
		const forMike = await listGroupResources(mike, groupId);
		expect(forMike?.items.map((r) => r.name)).toEqual(["Sign-up sheet"]);
		expect(forMike?.canLead).toBe(false);
		expect(await listGroupResources(member, groupId)).toBeNull();
	});
});

describe("files", () => {
	it("checks the file before handing out an upload link", async () => {
		const { storage } = fakeStorage();
		const ok = await _startResourceUpload(
			pat,
			{ groupId, fileName: "Week 3.pdf", size: 2000 },
			storage,
		);
		expect(ok.contentType).toBe("application/pdf");
		expect(ok.key.startsWith(`group-resources/${groupId}/`)).toBe(true);
		await expect(
			_startResourceUpload(
				pat,
				{ groupId, fileName: "virus.exe", size: 2000 },
				storage,
			),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_startResourceUpload(
				mike,
				{ groupId, fileName: "a.pdf", size: 2000 },
				storage,
			),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_startResourceUpload(
				pat,
				{ groupId, fileName: "a.pdf", size: 2000 },
				{ ...storage, configured: () => false },
			),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("saves only what really landed in storage, for this group", async () => {
		const { storage, objects, removed } = fakeStorage();
		const { key } = await _startResourceUpload(
			pat,
			{ groupId, fileName: "Week 3.pdf", size: 2000 },
			storage,
		);
		const save = (over: Record<string, unknown> = {}) =>
			_saveResourceFile(
				pat,
				{ groupId, key, fileName: "Week 3.pdf", name: "Week 3", ...over },
				storage,
			);
		// Nothing uploaded yet.
		await expect(save()).rejects.toBeInstanceOf(ValidationError);
		// Someone else's group's key.
		await expect(
			save({ key: "group-resources/other/abc.pdf" }),
		).rejects.toBeInstanceOf(ValidationError);
		// Uploaded with the wrong type: refused and cleaned up.
		objects.set(key, { size: 2000, contentType: "text/html" });
		await expect(save()).rejects.toBeInstanceOf(ValidationError);
		expect(removed).toContain(key);
		// The real thing.
		objects.set(key, { size: 2000, contentType: "application/pdf" });
		const { id } = await save();
		const row = await db.groupResource.findUniqueOrThrow({ where: { id } });
		expect(row.fileKey).toBe(key);
		expect(row.fileSize).toBe(2000);
		// Can't be saved twice.
		await expect(save()).rejects.toBeInstanceOf(ValidationError);
	});

	it("downloads follow who can see it; removing deletes the file", async () => {
		const { storage, objects, removed } = fakeStorage();
		async function addFile(visibility: "members" | "leaders") {
			const { key } = await _startResourceUpload(
				pat,
				{ groupId, fileName: "a.pdf", size: 10 },
				storage,
			);
			objects.set(key, { size: 10, contentType: "application/pdf" });
			const { id } = await _saveResourceFile(
				pat,
				{ groupId, key, fileName: "a.pdf", name: "A", visibility },
				storage,
			);
			return { id, key };
		}
		const shared = await addFile("members");
		const secret = await addFile("leaders");
		expect(await getResourceFileForDownload(mike, shared.id)).toEqual({
			key: shared.key,
			fileName: "a.pdf",
		});
		expect(await getResourceFileForDownload(mike, secret.id)).toBeNull();
		expect(await getResourceFileForDownload(member, shared.id)).toBeNull();
		expect(await getResourceFileForDownload(pat, secret.id)).not.toBeNull();

		await expect(
			_deleteResource(mike, { resourceId: shared.id }, storage),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _deleteResource(pat, { resourceId: shared.id }, storage);
		expect(removed).toContain(shared.key);
		await expect(
			_deleteResource(pat, { resourceId: shared.id }, storage),
		).rejects.toBeInstanceOf(NotFoundError);
	});
});
