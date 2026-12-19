// Announcements & pages against a real database (docs/07 § 110).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _deletePage, _savePage } from "../actions";
import {
	getPageBySlug,
	listHomeAnnouncements,
	listPagesForStaff,
	listPublicPages,
} from "../queries";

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
const staff: AppUser = { ...admin, role: "staff" };
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};
const leader: AppUser = { ...member, role: "leader" };

const page = (over: Record<string, unknown> = {}) => ({
	title: "Christmas Eve",
	body: "Join us at 5pm.\n\nhttps://example.org",
	visibility: "public",
	onHome: true,
	...over,
});

beforeEach(async () => {
	await resetTestDb();
});
afterAll(async () => {
	await disconnectTestDb();
});

describe("writing pages", () => {
	it("staff can write; leaders and members can't", async () => {
		const p = await _savePage(staff, page());
		expect(p.slug).toBe("christmas-eve");
		await expect(_savePage(leader, page())).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(_savePage(member, page())).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(listPagesForStaff(member)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});

	it("picks a free web address and refuses a taken one", async () => {
		await _savePage(admin, page());
		const second = await _savePage(admin, page());
		expect(second.slug).toBe("christmas-eve-2");
		await expect(
			_savePage(admin, page({ slug: "christmas-eve" })),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("refuses unsafe button links", async () => {
		await expect(
			_savePage(
				admin,
				page({ buttonLabel: "Go", buttonUrl: "javascript:alert(1)" }),
			),
		).rejects.toThrow();
	});

	it("deleting frees the address and is audited", async () => {
		const p = await _savePage(admin, page());
		await _deletePage(admin, { id: p.id });
		expect(await getPageBySlug("christmas-eve", { preview: true })).toBeNull();
		const again = await _savePage(admin, page());
		expect(again.slug).toBe("christmas-eve");
		const actions = (
			await db.auditLog.findMany({ select: { action: true } })
		).map((a) => a.action);
		expect(actions).toEqual(
			expect.arrayContaining(["page.created", "page.deleted"]),
		);
	});
});

describe("who sees what", () => {
	it("Private only with preview; Link only opens but isn't listed", async () => {
		await _savePage(admin, page({ title: "Draft", visibility: "private" }));
		await _savePage(admin, page({ title: "Secret link", visibility: "link" }));
		await _savePage(admin, page({ title: "Open" }));

		expect(await getPageBySlug("draft")).toBeNull();
		expect(await getPageBySlug("draft", { preview: true })).not.toBeNull();
		expect(await getPageBySlug("secret-link")).not.toBeNull();

		const listed = (await listPublicPages()).map((p) => p.title);
		expect(listed).toEqual(["Open"]);
		const home = (await listHomeAnnouncements()).map((p) => p.title);
		expect(home).toEqual(["Open"]);
	});

	it("Home follows the first and last days", async () => {
		await _savePage(
			admin,
			page({ title: "Later", homeFrom: "2999-01-01" }),
		);
		await _savePage(
			admin,
			page({ title: "Done", homeUntil: "2000-01-02" }),
		);
		await _savePage(admin, page({ title: "Off home", onHome: false }));
		expect(await listHomeAnnouncements()).toEqual([]);
		expect((await listPublicPages()).length).toBe(3);
	});
});
