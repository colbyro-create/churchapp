// Profile photo rules against a real database. Storage is faked: we check
// who may change a photo, what's stored, and that old files are cleaned up.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _removePersonPhoto, _setPersonPhoto } from "../photo-actions";

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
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
const parent: AppUser = { ...member, personId: "seed-person-sarah" };
const leader: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: { people: "edit" },
};
const today = new Date("2026-12-10T12:00:00Z");

let stored: string[];
let removed: string[];
const fakes = () => ({
	today,
	store: async (key: string) => {
		stored.push(key);
	},
	remove: async (key: string) => {
		removed.push(key);
	},
});

beforeEach(async () => {
	await resetTestDb();
	stored = [];
	removed = [];
	vi.stubEnv("STORAGE_ENDPOINT", "https://x.storage.supabase.co/storage/v1/s3");
	vi.stubEnv("STORAGE_ACCESS_KEY_ID", "k");
	vi.stubEnv("STORAGE_SECRET_ACCESS_KEY", "s");
	vi.stubEnv("STORAGE_PRIVATE_BUCKET", "people-photos");
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2015-03-01T00:00:00Z") },
	});
});
afterAll(async () => {
	vi.unstubAllEnvs();
	await disconnectTestDb();
});

describe("who may change a photo", () => {
	it("a member sets their own photo; only the key is saved", async () => {
		const { key } = await _setPersonPhoto(
			member,
			{ personId: "seed-person-member", bytes: jpeg },
			fakes(),
		);
		expect(key).toMatch(/^people\/seed-person-member\/[0-9a-f-]{36}\.jpg$/);
		expect(stored).toEqual([key]);
		const row = await db.person.findUniqueOrThrow({
			where: { id: "seed-person-member" },
		});
		expect(row.photoR2Key).toBe(key);
		expect(
			await db.auditLog.count({ where: { action: "person.photo_changed" } }),
		).toBe(1);
	});

	it("a member can't change someone else's photo", async () => {
		await expect(
			_setPersonPhoto(
				member,
				{ personId: "seed-person-pat", bytes: jpeg },
				fakes(),
			),
		).rejects.toThrow(NotFoundError);
		expect(stored).toEqual([]);
	});

	it("a parent can change their child's photo", async () => {
		await _setPersonPhoto(
			parent,
			{ personId: "seed-person-ellie", bytes: jpeg },
			fakes(),
		);
		expect(stored).toHaveLength(1);
	});

	it("a leader with People: edit can do adults but not children", async () => {
		await _setPersonPhoto(
			leader,
			{ personId: "seed-person-pat", bytes: jpeg },
			fakes(),
		);
		await expect(
			_setPersonPhoto(
				leader,
				{ personId: "seed-person-ellie", bytes: jpeg },
				fakes(),
			),
		).rejects.toThrow(NotFoundError);
	});
});

describe("file checks and cleanup", () => {
	it("only JPEGs under the size cap are accepted", async () => {
		await expect(
			_setPersonPhoto(
				admin,
				{ personId: "seed-person-pat", bytes: png },
				fakes(),
			),
		).rejects.toThrow(ValidationError);
		const huge = new Uint8Array(901 * 1024);
		huge.set([0xff, 0xd8, 0xff]);
		await expect(
			_setPersonPhoto(
				admin,
				{ personId: "seed-person-pat", bytes: huge },
				fakes(),
			),
		).rejects.toThrow(ValidationError);
	});

	it("replacing a photo deletes the old file; removing clears it", async () => {
		const first = await _setPersonPhoto(
			admin,
			{ personId: "seed-person-pat", bytes: jpeg },
			fakes(),
		);
		const second = await _setPersonPhoto(
			admin,
			{ personId: "seed-person-pat", bytes: jpeg },
			fakes(),
		);
		expect(removed).toEqual([first.key]);
		await _removePersonPhoto(admin, { personId: "seed-person-pat" }, fakes());
		expect(removed).toEqual([first.key, second.key]);
		const row = await db.person.findUniqueOrThrow({
			where: { id: "seed-person-pat" },
		});
		expect(row.photoR2Key).toBeNull();
	});

	it("does nothing when storage isn't set up", async () => {
		vi.stubEnv("STORAGE_PRIVATE_BUCKET", "");
		await expect(
			_setPersonPhoto(
				admin,
				{ personId: "seed-person-pat", bytes: jpeg },
				fakes(),
			),
		).rejects.toThrow(/isn't set up/);
	});
});
