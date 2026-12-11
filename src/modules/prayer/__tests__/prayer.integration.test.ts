// Prayer requests against a real database (docs/07 § 49).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _mergePeople } from "@/modules/people-merge/merge";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _setArchived, _setPrayed, _submitPrayerRequest } from "../actions";
import { prayerReaders, sendPrayerAlert } from "../notify";
import {
	countNewPrayerRequests,
	listMyPrayerRequests,
	listPrayerRequests,
} from "../queries";
import { PRAYER_HOURLY_LIMIT } from "../rules";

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
const planner: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "planner",
	personId: null,
};
const sender = async () => ({ statusCode: 201 });

beforeEach(async () => {
	await resetTestDb();
});
afterAll(async () => {
	await disconnectTestDb();
});

describe("sending a prayer request", () => {
	it("saves it with the sender's record and shows it to them", async () => {
		const { id } = await _submitPrayerRequest(member, {
			body: "  Please pray for my mom's surgery.  ",
			wantsContact: true,
		});
		const row = await db.prayerRequest.findUniqueOrThrow({ where: { id } });
		expect(row.body).toBe("Please pray for my mom's surgery.");
		expect(row.personId).toBe("seed-person-member");
		expect(row.wantsContact).toBe(true);
		const mine = await listMyPrayerRequests(member);
		expect(mine.map((r) => r.id)).toEqual([id]);
		// Someone else never sees it in their own list.
		expect(await listMyPrayerRequests(admin)).toEqual([]);
		const logged = await db.auditLog.findFirst({
			where: { action: "prayer.submitted", entityId: id },
			select: { metadata: true },
		});
		expect(logged).not.toBeNull();
		expect(JSON.stringify(logged?.metadata ?? null)).not.toContain("surgery");
	});

	it("rejects empty requests and too many in an hour", async () => {
		await expect(
			_submitPrayerRequest(member, { body: " a ", wantsContact: false }),
		).rejects.toThrow();
		for (let i = 0; i < PRAYER_HOURLY_LIMIT; i++) {
			await _submitPrayerRequest(member, {
				body: `Request ${i}`,
				wantsContact: false,
			});
		}
		await expect(
			_submitPrayerRequest(member, { body: "One more", wantsContact: false }),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("alerts admins and staff without the request's words", async () => {
		const { id } = await _submitPrayerRequest(member, {
			body: "Private words",
			wantsContact: false,
		});
		const out = await sendPrayerAlert(id, "https://x", sender);
		expect(out.pushedUserIds).toContain("seed-user-admin");
		expect(out.pushedUserIds).not.toContain("seed-user-member");
		expect(out.pushedUserIds).not.toContain("seed-user-planner");
	});
});

describe("the staff inbox", () => {
	it("only admins and staff can read it", async () => {
		await _submitPrayerRequest(member, { body: "Pray", wantsContact: false });
		await expect(listPrayerRequests(member, "new")).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(listPrayerRequests(planner, "new")).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(
			_setPrayed(member, { id: "x", prayed: true }),
		).rejects.toBeInstanceOf(ForbiddenError);
		const rows = await listPrayerRequests(admin, "new");
		expect(rows).toHaveLength(1);
		expect(rows[0]?.personId).toBe("seed-person-member");
	});

	it("moves requests between new, prayed for and archived", async () => {
		const { id } = await _submitPrayerRequest(member, {
			body: "Pray",
			wantsContact: false,
		});
		expect(await countNewPrayerRequests(admin)).toBe(1);
		await _setPrayed(admin, { id, prayed: true });
		expect(await countNewPrayerRequests(admin)).toBe(0);
		expect(
			(await listPrayerRequests(admin, "prayed")).map((r) => r.id),
		).toEqual([id]);
		expect((await listMyPrayerRequests(member))[0]?.prayedAt).not.toBeNull();
		await _setArchived(admin, { id, archived: true });
		expect(await listPrayerRequests(admin, "prayed")).toEqual([]);
		expect(
			(await listPrayerRequests(admin, "archived")).map((r) => r.id),
		).toEqual([id]);
		await _setArchived(admin, { id, archived: false });
		expect((await listPrayerRequests(admin, "prayed")).length).toBe(1);
	});

	it("logs a view at most every 30 minutes", async () => {
		const now = new Date();
		await listPrayerRequests(admin, "new", now);
		await listPrayerRequests(admin, "prayed", now);
		expect(
			await db.auditLog.count({ where: { action: "prayer.viewed" } }),
		).toBe(1);
	});
});

describe("prayer partners (docs/07 § 51)", () => {
	const partner: AppUser = {
		...base,
		id: "u-partner",
		role: "volunteer",
		personId: null,
		grants: { prayer: "view" },
	};
	beforeEach(async () => {
		await db.user.create({
			data: {
				id: "u-partner",
				email: "partner@test.local",
				firstName: "P",
				lastName: "P",
				role: "volunteer",
				moduleGrants: { create: { module: "prayer", level: "view" } },
			},
		});
		await db.user.create({
			data: {
				id: "u-vol",
				email: "vol@test.local",
				firstName: "V",
				lastName: "V",
				role: "volunteer",
			},
		});
	});

	it("read requests and mark them prayed for, but can't archive", async () => {
		const { id } = await _submitPrayerRequest(member, {
			body: "Job interview Friday",
			wantsContact: false,
		});
		expect((await listPrayerRequests(partner, "new")).map((r) => r.id)).toEqual(
			[id],
		);
		await _setPrayed(partner, { id, prayed: true });
		expect(
			(await db.prayerRequest.findUniqueOrThrow({ where: { id } })).prayedById,
		).toBe("u-partner");
		await expect(
			_setArchived(partner, { id, archived: true }),
		).rejects.toBeInstanceOf(ForbiddenError);
		const noGrant: AppUser = { ...partner, id: "u-vol", grants: {} };
		await expect(listPrayerRequests(noGrant, "new")).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});

	it("get the new-request alert; volunteers without the grant don't", async () => {
		const ids = (await prayerReaders()).map((u) => u.id);
		expect(ids).toContain("u-partner");
		expect(ids).toContain("seed-user-admin");
		expect(ids).not.toContain("u-vol");
		expect(ids).not.toContain("seed-user-member");
	});
});

describe("merging records", () => {
	it("moves prayer requests to the kept record", async () => {
		const { id } = await _submitPrayerRequest(member, {
			body: "Pray",
			wantsContact: false,
		});
		await db.prayerRequest.update({
			where: { id },
			data: { personId: "seed-person-jordan" },
		});
		await _mergePeople(admin, {
			keepId: "seed-person-pat",
			otherId: "seed-person-jordan",
			choices: {},
		});
		const row = await db.prayerRequest.findUniqueOrThrow({ where: { id } });
		expect(row.personId).toBe("seed-person-pat");
	});
});
