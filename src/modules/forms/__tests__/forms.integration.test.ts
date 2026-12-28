// Forms against a real database (docs/07 § 64).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ConflictError,
	ForbiddenError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _mergePeople } from "@/modules/people-merge/merge";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addField,
	_createForm,
	_deleteForm,
	_deleteSubmission,
	_moveField,
	_saveFormSettings,
	_setSubmissionStatus,
	_submitForm,
	_updateField,
} from "../actions";
import { sendNewSubmissionAlert } from "../notify";
import {
	countNewResponses,
	getPublicForm,
	getResponse,
	listForms,
	listPersonResponses,
	listResponses,
} from "../queries";
import { DAILY_LIMIT_PER_EMAIL } from "../rules";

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
	email: "member@example.test",
	role: "member",
	personId: "seed-person-member",
};
const leader: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: null,
	grants: { people: "manage", services: "manage" },
};
const sender = async () => ({ statusCode: 201 });

beforeEach(async () => {
	await resetTestDb();
});
afterAll(async () => {
	await disconnectTestDb();
});

async function openConnectForm(over: Record<string, unknown> = {}) {
	const { id } = await _createForm(admin, { title: "Connect card" });
	await _addField(admin, {
		formId: id,
		label: "How can we pray for you?",
		type: "long_text",
		help: "",
		required: false,
		mapsTo: null,
		optionsText: "",
	});
	const form = await db.form.findUniqueOrThrow({
		where: { id },
		select: { title: true, description: true, confirmationMessage: true },
	});
	await _saveFormSettings(admin, {
		id,
		title: form.title,
		description: form.description ?? "",
		confirmationMessage: form.confirmationMessage ?? "",
		isOpen: true,
		requireSignIn: false,
		notifyStaff: true,
		tagId: null,
		...over,
	});
	const fields = await db.formField.findMany({
		where: { formId: id },
		orderBy: { position: "asc" },
	});
	const by = (m: string) => fields.find((f) => f.mapsTo === m)?.id as string;
	return {
		id,
		fields,
		first: by("first_name"),
		last: by("last_name"),
		email: by("email"),
		prayer: fields.find((f) => f.type === "long_text")?.id as string,
	};
}

describe("who can build and read forms", () => {
	it("only admins and staff", async () => {
		await expect(_createForm(leader, {})).rejects.toThrow(ForbiddenError);
		await expect(_createForm(member, {})).rejects.toThrow(ForbiddenError);
		const { id } = await _createForm(admin, {});
		await expect(listForms(leader)).rejects.toThrow(ForbiddenError);
		await expect(listResponses(member, id)).rejects.toThrow(ForbiddenError);
		expect(await countNewResponses(leader)).toBe(0);
		expect(await listPersonResponses(member, "seed-person-member")).toEqual([]);
		const logged = await db.auditLog.findFirst({
			where: { action: "form.created", entityId: id },
		});
		expect(logged).not.toBeNull();
	});
});

describe("building", () => {
	it("starts blank and Private: only first name, last name and email", async () => {
		const { id } = await _createForm(admin, { title: "Baptism" });
		const pub = await getPublicForm(id);
		expect(pub).toEqual({ state: "closed", title: "Baptism" });
		const fields = await db.formField.findMany({
			where: { formId: id },
			orderBy: { position: "asc" },
		});
		expect(fields.map((f) => f.mapsTo)).toEqual([
			"first_name",
			"last_name",
			"email",
		]);
		expect(fields.every((f) => f.required)).toBe(true);
		expect(fields.map((f) => f.position)).toEqual([0, 1, 2]);
	});

	it("checks questions: choices, profile details and one per detail", async () => {
		const { id } = await _createForm(admin, { title: "Connect card" });
		const base = { help: "", required: false, mapsTo: null, optionsText: "" };
		await expect(
			_addField(admin, { formId: id, label: "Pick", type: "choice", ...base }),
		).rejects.toThrow(ValidationError);
		await expect(
			_addField(admin, {
				formId: id,
				label: "Mail",
				type: "short_text",
				...base,
				mapsTo: "email",
			}),
		).rejects.toThrow(ValidationError);
		await expect(
			_addField(admin, {
				formId: id,
				label: "Another email",
				type: "email",
				...base,
				mapsTo: "email",
			}),
		).rejects.toThrow("Another question already fills");
		const added = await _addField(admin, {
			formId: id,
			label: "Shirt",
			type: "choice",
			...base,
			optionsText: "S\nM\nL",
		});
		const row = await db.formField.findUniqueOrThrow({
			where: { id: added.id },
		});
		expect(row.options).toEqual(["S", "M", "L"]);
		// A heading is never required.
		const h = await _addField(admin, {
			formId: id,
			label: "Part 2",
			type: "heading",
			...base,
			required: true,
		});
		expect(
			(await db.formField.findUniqueOrThrow({ where: { id: h.id } })).required,
		).toBe(false);
		await _updateField(admin, {
			id: added.id,
			label: "T-shirt",
			type: "choice",
			...base,
			optionsText: "S\nM",
		});
		expect(
			(await db.formField.findUniqueOrThrow({ where: { id: added.id } }))
				.options,
		).toEqual(["S", "M"]);
	});

	it("moves questions up and down", async () => {
		const { id } = await _createForm(admin, { title: "Serve" });
		const before = await db.formField.findMany({
			where: { formId: id },
			orderBy: { position: "asc" },
		});
		await _moveField(admin, { id: before[1].id, dir: "up" });
		const after = await db.formField.findMany({
			where: { formId: id },
			orderBy: { position: "asc" },
		});
		expect(after[0].id).toBe(before[1].id);
		expect(after[1].id).toBe(before[0].id);
		// The first one can't go higher.
		await _moveField(admin, { id: after[0].id, dir: "up" });
	});

	it("rejects a tag that doesn't exist", async () => {
		await expect(openConnectForm({ tagId: "nope" })).rejects.toThrow(
			ValidationError,
		);
	});
});

describe("sending", () => {
	it("a signed-out adult gets a Visitor record and the form's tag", async () => {
		const tag = await db.tag.create({ data: { name: "Connect card" } });
		const f = await openConnectForm({ tagId: tag.id });
		const { id, personId } = await _submitForm(null, {
			formId: f.id,
			adult: true,
			answers: {
				[f.first]: "Grace",
				[f.last]: "Hopper",
				[f.email]: "Grace@Example.test",
				[f.prayer]: "My job search",
			},
		});
		expect(personId).not.toBeNull();
		const p = await db.person.findUniqueOrThrow({
			where: { id: personId as string },
			select: { firstName: true, email: true, createdVia: true },
		});
		expect(p).toMatchObject({ firstName: "Grace", createdVia: "guest" });
		expect(p.email?.toLowerCase()).toBe("grace@example.test");
		expect(
			await db.personTag.count({ where: { personId: personId as string } }),
		).toBe(1);
		const row = await db.formSubmission.findUniqueOrThrow({ where: { id } });
		expect(row.email).toBe("grace@example.test");
		expect(row.status).toBe("new");
		expect(await countNewResponses(admin)).toBe(1);

		const alert = await sendNewSubmissionAlert(id, "https://x", sender);
		expect(alert.personName).toBe("Grace Hopper");
		expect(alert.userIds).toContain("seed-user-admin");
		expect(alert.userIds).not.toContain("seed-user-member");
	});

	it("no record without the 18+ box, or for a child's birthday", async () => {
		const f = await openConnectForm();
		const answers = {
			[f.first]: "Kid",
			[f.last]: "Smith",
			[f.email]: "kid@example.test",
		};
		const r1 = await _submitForm(null, { formId: f.id, answers });
		expect(r1.personId).toBeNull();
		const alert = await sendNewSubmissionAlert(r1.id, "https://x", sender);
		expect(alert.personName).toBeNull();

		const b = await db.formField.create({
			data: {
				formId: f.id,
				label: "Birthday",
				type: "date",
				mapsTo: "birthdate",
				position: 99,
			},
		});
		const r2 = await _submitForm(
			null,
			{
				formId: f.id,
				adult: true,
				answers: { ...answers, [b.id]: "2015-05-01" },
			},
			new Date("2026-12-01T12:00:00Z"),
		);
		expect(r2.personId).toBeNull();
		expect(
			await db.person.count({ where: { email: "kid@example.test" } }),
		).toBe(0);
	});

	it("a signed-in member's answers go on their own record", async () => {
		const f = await openConnectForm();
		const { personId } = await _submitForm(member, {
			formId: f.id,
			answers: {
				[f.first]: "Someone",
				[f.last]: "Else",
				[f.email]: "other@example.test",
			},
		});
		expect(personId).toBe("seed-person-member");
		const mine = await listPersonResponses(admin, "seed-person-member");
		expect(mine).toHaveLength(1);
	});

	it("checks answers, closed forms and sign-in", async () => {
		const f = await openConnectForm();
		await expect(
			_submitForm(null, { formId: f.id, answers: { [f.first]: "A" } }),
		).rejects.toThrow(ValidationError);
		await _saveFormSettings(admin, {
			id: f.id,
			title: "Connect card",
			isOpen: true,
			requireSignIn: true,
			notifyStaff: false,
			tagId: null,
		});
		const answers = {
			[f.first]: "A",
			[f.last]: "B",
			[f.email]: "a@example.test",
		};
		await expect(_submitForm(null, { formId: f.id, answers })).rejects.toThrow(
			ForbiddenError,
		);
		const ok = await _submitForm(member, { formId: f.id, answers });
		// Staff alerts off → nobody hears.
		expect(
			(await sendNewSubmissionAlert(ok.id, "https://x", sender)).userIds,
		).toEqual([]);
		await _saveFormSettings(admin, {
			id: f.id,
			title: "Connect card",
			isOpen: false,
			requireSignIn: false,
			notifyStaff: false,
			tagId: null,
		});
		await expect(
			_submitForm(member, { formId: f.id, answers }),
		).rejects.toThrow(ConflictError);
		// Private (docs/07 § 108): staff can open it and send a test.
		expect((await getPublicForm(f.id))?.state).toBe("closed");
		expect(await getPublicForm(f.id, { preview: true })).toMatchObject({
			state: "open",
			isPrivate: true,
		});
		await expect(
			_submitForm(admin, { formId: f.id, answers }),
		).resolves.toMatchObject({ id: expect.any(String) });
		await _deleteForm(admin, { id: f.id });
		expect(await getPublicForm(f.id)).toBeNull();
	});

	it("limits how many one email can send in a day", async () => {
		const f = await openConnectForm();
		const answers = {
			[f.first]: "Spam",
			[f.last]: "Bot",
			[f.email]: "spam@example.test",
		};
		for (let i = 0; i < DAILY_LIMIT_PER_EMAIL; i++)
			await _submitForm(null, { formId: f.id, answers });
		await expect(_submitForm(null, { formId: f.id, answers })).rejects.toThrow(
			ConflictError,
		);
	});
});

describe("reviewing", () => {
	it("viewing is audited; reviewing and deleting work", async () => {
		const f = await openConnectForm();
		const { id } = await _submitForm(null, {
			formId: f.id,
			adult: true,
			answers: {
				[f.first]: "Ann",
				[f.last]: "Lee",
				[f.email]: "ann@example.test",
				[f.prayer]: "Private words",
			},
		});
		const list = await listResponses(admin, f.id, "new");
		expect(list.map((r) => r.id)).toEqual([id]);
		expect(list[0].name).toBe("Ann Lee");
		const detail = await getResponse(admin, id);
		expect(detail?.answers.find((a) => a.fieldId === f.prayer)?.value).toBe(
			"Private words",
		);
		const viewed = await db.auditLog.findFirst({
			where: { action: "form.submission_viewed", entityId: id },
			select: { metadata: true },
		});
		expect(viewed).not.toBeNull();
		expect(JSON.stringify(viewed?.metadata)).not.toContain("Private");

		await _setSubmissionStatus(admin, { id, status: "reviewed" });
		expect(await listResponses(admin, f.id, "new")).toEqual([]);
		expect(await countNewResponses(admin)).toBe(0);
		await expect(
			_setSubmissionStatus(member, { id, status: "new" }),
		).rejects.toThrow(ForbiddenError);
		await expect(_deleteSubmission(leader, { id })).rejects.toThrow(
			ForbiddenError,
		);
		await _deleteSubmission(admin, { id });
		expect(await db.formSubmission.count()).toBe(0);
		expect(
			await db.auditLog.count({
				where: { action: "form.submission_deleted", entityId: id },
			}),
		).toBe(1);
	});

	it("merging people moves their form responses", async () => {
		const f = await openConnectForm();
		const { personId } = await _submitForm(null, {
			formId: f.id,
			adult: true,
			answers: {
				[f.first]: "Dup",
				[f.last]: "Person",
				[f.email]: "dup@example.test",
			},
		});
		await _mergePeople(admin, {
			keepId: "seed-person-member",
			otherId: personId as string,
		});
		expect(
			await db.formSubmission.count({
				where: { personId: "seed-person-member" },
			}),
		).toBe(1);
	});
});
