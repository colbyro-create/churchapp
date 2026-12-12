// Church emails against a real database (docs/07 § 67).
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

type Mail = { to: string; subject: string; text: string };
const mail = vi.hoisted(() => ({
	on: true,
	sent: [] as { to: string; subject: string; text: string }[],
	batches: 0,
}));
vi.mock("@/lib/email/send", () => ({
	EMAIL_FROM: "test@example.test",
	emailEnabled: () => mail.on,
	sendEmail: async (m: Mail) => {
		if (!mail.on) return false;
		mail.sent.push(m);
		return true;
	},
	sendEmailBatch: async (list: Mail[]) => {
		if (!mail.on) return false;
		mail.batches++;
		mail.sent.push(...list);
		return true;
	},
}));

import {
	ConflictError,
	ForbiddenError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _createList } from "@/modules/lists/actions";
import { EMPTY_RULES } from "@/modules/lists/rules";
import { _mergePeople } from "@/modules/people-merge/merge";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_saveGreeting,
	_sendListEmail,
	_sendTestEmail,
	_setEmailSetting,
} from "../core";
import {
	getEmailSetting,
	getGreetingSettings,
	getListAudience,
	getListEmail,
	listListEmails,
} from "../queries";
import { deliverListEmail, runGreetings, runPendingListEmails } from "../send";

const base = {
	clerkId: null,
	firstName: "Pat",
	lastName: "U",
	email: "staff@example.test",
	campusId: "seed-campus-main",
};
const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const leader: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: { people: "edit" },
};
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};

const ORIGIN = "https://my.example.test";
// 10 AM in Texas on June 15, 2026.
const NOW = new Date("2026-06-15T15:00:00Z");

async function person(
	id: string,
	over: Partial<{
		firstName: string;
		email: string | null;
		birthdate: Date | null;
		anniversary: Date | null;
	}> = {},
) {
	await db.person.create({
		data: {
			id,
			campusId: "seed-campus-main",
			firstName: over.firstName ?? id,
			lastName: "Test",
			email: over.email === undefined ? `${id}@example.test` : over.email,
			birthdate:
				over.birthdate === undefined ? new Date("1980-01-10") : over.birthdate,
			anniversary: over.anniversary ?? null,
		},
	});
}

async function taggedList(ids: string[]) {
	const tag = await db.tag.create({
		data: { name: `Email ${Math.random()}` },
		select: { id: true },
	});
	await db.personTag.createMany({
		data: ids.map((personId) => ({ personId, tagId: tag.id })),
	});
	return (
		await _createList(admin, {
			name: "Email test list",
			rules: { ...EMPTY_RULES, tagsAll: [tag.id] },
		})
	).id;
}

beforeEach(async () => {
	await resetTestDb();
	mail.on = true;
	mail.sent = [];
	mail.batches = 0;
});
afterAll(disconnectTestDb);

describe("emailing a list", () => {
	it("skips children, joins shared addresses, and adds a stop link", async () => {
		await person("ann", { firstName: "Ann", email: "home@example.test" });
		await person("bob", { firstName: "Bob", email: "HOME@example.test" });
		await person("kid", { birthdate: new Date("2015-03-03") });
		await person("noemail", { email: null });
		await person("cy", { firstName: "Cy" });
		const listId = await taggedList(["ann", "bob", "kid", "noemail", "cy"]);

		const audience = await getListAudience(admin, listId, NOW);
		expect(audience.recipients.map((r) => r.names).sort()).toEqual([
			"Ann & Bob",
			"Cy",
		]);
		expect(audience).toMatchObject({ skippedChildren: 1, skippedNoEmail: 1 });

		const { id, count } = await _sendListEmail(
			admin,
			{ listId, subject: "Hi {first_name}", body: "See you, {first_name}." },
			NOW,
		);
		expect(count).toBe(2);
		expect(await deliverListEmail(id, ORIGIN)).toEqual({ sent: 2, failed: 0 });
		expect(mail.batches).toBe(1);
		const home = mail.sent.find((m) => m.to === "home@example.test");
		expect(home?.subject).toBe("Hi Ann & Bob");
		expect(home?.text).toContain("See you, Ann & Bob.");
		expect(home?.text).toMatch(/\/email-settings\/[\w-]{20,}/);
		expect(mail.sent.some((m) => m.to === "kid@example.test")).toBe(false);

		const detail = await getListEmail(admin, id);
		expect(detail).toMatchObject({ sent: 2, pending: 0, finished: true });
		expect((await listListEmails(admin))[0]).toMatchObject({ id, sent: 2 });
		const log = await db.auditLog.findFirst({
			where: { action: "email.list_sent", entityId: id },
		});
		expect(log).not.toBeNull();
		// Nothing left for the daily safety net.
		expect(
			await runPendingListEmails({
				origin: ORIGIN,
				now: new Date(Date.now() + 3_600_000),
			}),
		).toBe(0);
	});

	it("is for admin + staff only", async () => {
		await person("ann");
		const listId = await taggedList(["ann"]);
		const input = { listId, subject: "Hi", body: "Hello" };
		await expect(_sendListEmail(leader, input, NOW)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(_sendListEmail(member, input, NOW)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(getListAudience(leader, listId)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(
			_saveGreeting(leader, {
				kind: "birthday",
				enabled: true,
				subject: "x",
				body: "y",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("needs email set up, someone to send to, and a pause after 3 an hour", async () => {
		await person("kid", { birthdate: new Date("2016-01-01") });
		await person("ann");
		const kidsOnly = await taggedList(["kid"]);
		const listId = await taggedList(["ann"]);
		await expect(
			_sendListEmail(
				admin,
				{ listId: kidsOnly, subject: "Hi", body: "x" },
				NOW,
			),
		).rejects.toBeInstanceOf(ValidationError);
		mail.on = false;
		await expect(
			_sendListEmail(admin, { listId, subject: "Hi", body: "x" }, NOW),
		).rejects.toBeInstanceOf(ConflictError);
		mail.on = true;
		const now = new Date();
		for (let i = 0; i < 3; i++) {
			await _sendListEmail(admin, { listId, subject: "Hi", body: "x" }, now);
		}
		await expect(
			_sendListEmail(admin, { listId, subject: "Hi", body: "x" }, now),
		).rejects.toBeInstanceOf(ConflictError);
	});

	it("sends a test to the person writing it", async () => {
		const r = await _sendTestEmail(admin, {
			kind: "anniversary",
			subject: "Happy {years} anniversary",
			body: "Hi {first_name}",
		});
		expect(r.to).toBe("staff@example.test");
		expect(mail.sent[0]).toMatchObject({
			to: "staff@example.test",
			subject: "[Test] Happy 10th anniversary",
			text: expect.stringContaining("Hi Pat"),
		});
	});
});

describe("stop these emails", () => {
	it("turns off everyone at that address, and back on", async () => {
		await person("ann", { email: "home@example.test" });
		await person("bob", { email: "Home@Example.test" });
		const listId = await taggedList(["ann", "bob"]);
		const { id } = await _sendListEmail(
			admin,
			{ listId, subject: "Hi", body: "x" },
			NOW,
		);
		await deliverListEmail(id, ORIGIN);
		const token = mail.sent[0].text.match(/email-settings\/([\w-]+)/)?.[1];
		expect(token).toBeTruthy();
		expect(await getEmailSetting(token as string)).toEqual({
			maskedEmail: "h•••@example.test",
			stopped: false,
		});
		await _setEmailSetting({ token, stop: true });
		const off = await db.person.findMany({
			where: { id: { in: ["ann", "bob"] } },
			select: { emailOptOutAt: true },
		});
		expect(off.every((p) => p.emailOptOutAt)).toBe(true);
		const audience = await getListAudience(admin, listId, NOW);
		expect(audience.recipients).toHaveLength(0);
		expect(audience.skippedOptOut).toBe(2);
		await _setEmailSetting({ token, stop: false });
		expect((await getListAudience(admin, listId, NOW)).recipients).toHaveLength(
			1,
		);
		await expect(
			_setEmailSetting({ token: "x".repeat(32), stop: true }),
		).rejects.toThrow();
	});
});

describe("birthday + anniversary emails", () => {
	it("send once, to adults only, when turned on", async () => {
		await person("ann", {
			firstName: "Ann",
			birthdate: new Date("1985-06-15"),
			email: "home@example.test",
		});
		await person("bob", {
			firstName: "Bob",
			birthdate: new Date("1984-02-02"),
			email: "home@example.test",
			anniversary: new Date("2006-06-15"),
		});
		await person("amy", {
			birthdate: new Date("1984-02-02"),
			email: "home@example.test",
			anniversary: new Date("2006-06-15"),
			firstName: "Amy",
		});
		await person("kid", { birthdate: new Date("2014-06-15") });
		await person("off", { birthdate: new Date("1970-06-15") });
		await db.person.update({
			where: { id: "off" },
			data: { emailOptOutAt: new Date() },
		});

		// Off until turned on.
		expect(await runGreetings({ origin: ORIGIN, now: NOW })).toEqual({
			birthday: 0,
			anniversary: 0,
		});
		for (const kind of ["birthday", "anniversary"] as const) {
			await _saveGreeting(admin, {
				kind,
				enabled: true,
				subject:
					kind === "birthday"
						? "Happy birthday {first_name}"
						: "Happy {years} anniversary",
				body: "Hi {first_name}",
			});
		}
		const settings = await getGreetingSettings(admin, NOW);
		expect(settings[0].upcoming.map((u) => u.id)).toEqual(["ann"]);

		expect(await runGreetings({ origin: ORIGIN, now: NOW })).toEqual({
			birthday: 1,
			anniversary: 1,
		});
		expect(mail.sent.map((m) => m.subject).sort()).toEqual([
			"Happy 20th anniversary",
			"Happy birthday Ann",
		]);
		const couple = mail.sent.find((m) => m.subject.includes("anniversary"));
		expect(couple?.text).toContain("Hi Amy & Bob");
		expect(couple?.text).toContain("/email-settings/");
		// The next run that day (or a re-run) sends nothing more.
		expect(await runGreetings({ origin: ORIGIN, now: NOW })).toEqual({
			birthday: 0,
			anniversary: 0,
		});
		expect(mail.sent).toHaveLength(2);
		expect(
			(await getGreetingSettings(admin, NOW)).map((s) => s.sentThisYear),
		).toEqual([1, 2]);
	});

	it("a merge keeps one greeting per year", async () => {
		await person("ann", { birthdate: new Date("1985-06-15") });
		await person("ann2", { birthdate: new Date("1985-06-15") });
		await db.greetingSend.createMany({
			data: [
				{ personId: "ann", kind: "birthday", year: 2026, email: "a@x" },
				{ personId: "ann2", kind: "birthday", year: 2026, email: "a@x" },
				{ personId: "ann2", kind: "birthday", year: 2025, email: "a@x" },
			],
		});
		await db.person.update({
			where: { id: "ann2" },
			data: { emailOptOutAt: new Date() },
		});
		await _mergePeople(admin, { keepId: "ann", otherId: "ann2", choices: {} });
		const rows = await db.greetingSend.findMany({
			where: { personId: "ann" },
			orderBy: { year: "asc" },
		});
		expect(rows.map((r) => r.year)).toEqual([2025, 2026]);
		const kept = await db.person.findUnique({ where: { id: "ann" } });
		expect(kept?.emailOptOutAt).not.toBeNull();
	});
});
