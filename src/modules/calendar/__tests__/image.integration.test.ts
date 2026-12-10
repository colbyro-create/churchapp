// Event graphics (docs/07 § 36) against a real database. Storage is faked:
// we check who may change a picture, that a repeating event shares one
// picture, and that unused files are cleaned up.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _removeEventImage, _setEventImage } from "../image-actions";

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
const leaderEdit: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: { calendar: "edit" },
};
const leaderView: AppUser = { ...leaderEdit, grants: { calendar: "view" } };

let stored: string[];
let removed: string[];
const fakes = () => ({
	store: async (key: string) => {
		stored.push(key);
	},
	remove: async (key: string) => {
		removed.push(key);
	},
});

const common = {
	eventType: "gathering" as const,
	campusId: "seed-campus-main",
	createdByUserId: "seed-user-admin",
};

beforeEach(async () => {
	await resetTestDb();
	stored = [];
	removed = [];
	vi.stubEnv("STORAGE_ENDPOINT", "https://x.storage.supabase.co/storage/v1/s3");
	vi.stubEnv("STORAGE_ACCESS_KEY_ID", "k");
	vi.stubEnv("STORAGE_SECRET_ACCESS_KEY", "s");
	vi.stubEnv("STORAGE_PRIVATE_BUCKET", "people-photos");
	await db.event.create({
		data: {
			...common,
			id: "ev-plain",
			name: "Picnic",
			startsAt: new Date("2027-02-01T17:00:00Z"),
		},
	});
	await db.event.create({
		data: {
			...common,
			id: "ev-root",
			name: "Bible Study",
			recurrenceRule: "FREQ=WEEKLY",
			startsAt: new Date("2027-02-03T00:00:00Z"),
		},
	});
	for (const [id, day] of [
		["ev-2", "10"],
		["ev-3", "17"],
	]) {
		await db.event.create({
			data: {
				...common,
				id,
				name: "Bible Study",
				recurrenceParentId: "ev-root",
				startsAt: new Date(`2027-02-${day}T00:00:00Z`),
			},
		});
	}
});
afterAll(async () => {
	vi.unstubAllEnvs();
	await disconnectTestDb();
});

const keyOf = async (id: string) =>
	(
		await db.event.findUniqueOrThrow({
			where: { id },
			select: { imageKey: true },
		})
	).imageKey;

describe("who may change an event picture", () => {
	it("admin sets one; only the key is saved, and it's audited", async () => {
		const { key } = await _setEventImage(
			admin,
			{ eventId: "ev-plain", bytes: jpeg },
			fakes(),
		);
		expect(key).toMatch(/^events\/ev-plain\/[0-9a-f-]{36}\.jpg$/);
		expect(stored).toEqual([key]);
		expect(await keyOf("ev-plain")).toBe(key);
		const log = await db.auditLog.findFirst({
			where: { action: "event.image_changed", entityId: "ev-plain" },
		});
		expect(log?.actorUserId).toBe("seed-user-admin");
	});

	it("a leader with Calendar: edit may; Calendar: view may not", async () => {
		await _setEventImage(
			leaderEdit,
			{ eventId: "ev-plain", bytes: jpeg },
			fakes(),
		);
		await expect(
			_setEventImage(leaderView, { eventId: "ev-plain", bytes: jpeg }, fakes()),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("members may not add or remove pictures", async () => {
		await expect(
			_setEventImage(member, { eventId: "ev-plain", bytes: jpeg }, fakes()),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_removeEventImage(member, { eventId: "ev-plain" }, fakes()),
		).rejects.toBeInstanceOf(ForbiddenError);
		expect(stored).toEqual([]);
	});

	it("rejects files that aren't JPEGs, and unknown or deleted events", async () => {
		await expect(
			_setEventImage(admin, { eventId: "ev-plain", bytes: png }, fakes()),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_setEventImage(admin, { eventId: "nope", bytes: jpeg }, fakes()),
		).rejects.toBeInstanceOf(NotFoundError);
		await db.event.update({
			where: { id: "ev-plain" },
			data: { deletedAt: new Date() },
		});
		await expect(
			_setEventImage(admin, { eventId: "ev-plain", bytes: jpeg }, fakes()),
		).rejects.toBeInstanceOf(NotFoundError);
	});

	it("is refused while storage isn't set up", async () => {
		vi.stubEnv("STORAGE_PRIVATE_BUCKET", "");
		await expect(
			_setEventImage(admin, { eventId: "ev-plain", bytes: jpeg }, fakes()),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});

describe("repeating events and clean-up", () => {
	it("one picture covers every date in the series", async () => {
		const { key } = await _setEventImage(
			admin,
			{ eventId: "ev-3", bytes: jpeg },
			fakes(),
		);
		expect(key.startsWith("events/ev-root/")).toBe(true);
		for (const id of ["ev-root", "ev-2", "ev-3"]) {
			expect(await keyOf(id)).toBe(key);
		}
		expect(await keyOf("ev-plain")).toBeNull();
	});

	it("replacing a picture deletes the old file", async () => {
		const first = await _setEventImage(
			admin,
			{ eventId: "ev-root", bytes: jpeg },
			fakes(),
		);
		const second = await _setEventImage(
			admin,
			{ eventId: "ev-2", bytes: jpeg },
			fakes(),
		);
		expect(removed).toEqual([first.key]);
		expect(await keyOf("ev-root")).toBe(second.key);
	});

	it("keeps a file another live event still uses", async () => {
		const { key } = await _setEventImage(
			admin,
			{ eventId: "ev-root", bytes: jpeg },
			fakes(),
		);
		// A split series: the plain event now shares the old picture.
		await db.event.update({
			where: { id: "ev-plain" },
			data: { imageKey: key },
		});
		await _removeEventImage(admin, { eventId: "ev-2" }, fakes());
		expect(removed).toEqual([]);
		expect(await keyOf("ev-3")).toBeNull();
		await _removeEventImage(admin, { eventId: "ev-plain" }, fakes());
		expect(removed).toEqual([key]);
	});
});
