// Forms v2 against a real database (docs/07 § 135): blank start, the
// "Add a field" list, workflow questions, show-only-if, profile fields,
// copies, and the submissions table + download.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { workflowFromTemplate } from "@/modules/workflows/__tests__/templates";
import { _createWorkflow } from "@/modules/workflows/actions";
import { listWorkflows } from "@/modules/workflows/queries";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addPaletteField,
	_copyForm,
	_createForm,
	_removeField,
	_reorderFields,
	_saveField,
	_saveFormBasics,
	_saveFormSettings,
	_submitForm,
} from "../actions";
import {
	getPublicForm,
	listForms,
	listSubmissionTable,
	submissionsCsv,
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
	grants: { people: "manage" },
};

beforeEach(async () => {
	await resetTestDb();
});
afterAll(async () => {
	await disconnectTestDb();
});

async function fieldsOf(formId: string) {
	return db.formField.findMany({
		where: { formId },
		orderBy: { position: "asc" },
	});
}

async function openForm(title = "Connect card") {
	const { id } = await _createForm(admin, { title });
	await _saveFormSettings(admin, { id, isOpen: true });
	const f = await fieldsOf(id);
	const by = (m: string) => f.find((x) => x.mapsTo === m)?.id as string;
	return {
		id,
		first: by("first_name"),
		last: by("last_name"),
		email: by("email"),
	};
}

describe("who can build", () => {
	it("only admins and staff use the builder", async () => {
		const { id } = await _createForm(admin, { title: "X" });
		await expect(
			_addPaletteField(leader, { formId: id, key: "b_text" }),
		).rejects.toThrow(ForbiddenError);
		await expect(
			_addPaletteField(member, { formId: id, key: "b_text" }),
		).rejects.toThrow(ForbiddenError);
		const f = await fieldsOf(id);
		await expect(
			_saveField(member, { id: f[0].id, label: "Hi", required: true }),
		).rejects.toThrow(ForbiddenError);
		await expect(
			_reorderFields(leader, { formId: id, ids: f.map((x) => x.id) }),
		).rejects.toThrow(ForbiddenError);
		await expect(_copyForm(member, { id })).rejects.toThrow(ForbiddenError);
		await expect(
			_saveFormBasics(leader, { id, title: "Nope" }),
		).rejects.toThrow(ForbiddenError);
		await expect(listSubmissionTable(leader, id)).rejects.toThrow(
			ForbiddenError,
		);
		await expect(submissionsCsv(member, id)).rejects.toThrow(ForbiddenError);
	});
});

describe("building", () => {
	it("name and email can't be removed, made optional or changed", async () => {
		const { id } = await _createForm(admin, { title: "X" });
		const [first] = await fieldsOf(id);
		await expect(_removeField(admin, { id: first.id })).rejects.toThrow(
			ValidationError,
		);
		await _saveField(admin, {
			id: first.id,
			label: "Your first name",
			required: false,
		});
		const after = await db.formField.findUniqueOrThrow({
			where: { id: first.id },
		});
		expect(after).toMatchObject({ label: "Your first name", required: true });
	});

	it("adds from the list; a profile detail only once", async () => {
		const { id } = await _createForm(admin, { title: "X" });
		await _addPaletteField(admin, { formId: id, key: "p_phone" });
		await expect(
			_addPaletteField(admin, { formId: id, key: "p_phone" }),
		).rejects.toThrow("already asks");
		const g = await _addPaletteField(admin, { formId: id, key: "p_gender" });
		const row = await db.formField.findUniqueOrThrow({ where: { id: g.id } });
		expect(row).toMatchObject({ mapsTo: "gender", type: "dropdown" });
		// The profile's own choices can't be edited.
		await _saveField(admin, {
			id: g.id,
			label: "Gender",
			required: false,
			options: ["Other"],
		});
		expect(
			(await db.formField.findUniqueOrThrow({ where: { id: g.id } })).options,
		).toEqual(["Male", "Female"]);
	});

	it("drag order is saved; a condition can't point at a later question", async () => {
		const { id } = await _createForm(admin, { title: "X" });
		const yes = await _addPaletteField(admin, { formId: id, key: "b_yes_no" });
		const text = await _addPaletteField(admin, { formId: id, key: "b_text" });
		await _saveField(admin, {
			id: text.id,
			label: "How did you hear about us?",
			required: true,
			showIf: { fieldId: yes.id, values: ["yes"] },
		});
		await expect(
			_saveField(admin, {
				id: yes.id,
				label: "First Sunday?",
				required: false,
				showIf: { fieldId: text.id, values: ["x"] },
			}),
		).rejects.toThrow("earlier question");
		// Moving the follow-up above its condition drops the condition.
		const ids = (await fieldsOf(id)).map((f) => f.id);
		const moved = [text.id, ...ids.filter((x) => x !== text.id)];
		await _reorderFields(admin, { formId: id, ids: moved });
		const after = await fieldsOf(id);
		expect(after.map((f) => f.id)).toEqual(moved);
		expect(after[0].showIf).toBeNull();
		await expect(
			_reorderFields(admin, { formId: id, ids: moved.slice(1) }),
		).rejects.toThrow(ValidationError);
	});

	it("title + description save from the builder; a copy keeps questions", async () => {
		const { id } = await _createForm(admin, { title: "X" });
		await _saveFormBasics(admin, {
			id,
			title: "Plan a visit",
			description: "We can't wait to meet you",
		});
		const yes = await _addPaletteField(admin, { formId: id, key: "b_yes_no" });
		const t = await _addPaletteField(admin, { formId: id, key: "b_text" });
		await _saveField(admin, {
			id: t.id,
			label: "Kids' ages",
			required: false,
			showIf: { fieldId: yes.id, values: ["yes"] },
		});
		const copy = await _copyForm(admin, { id });
		const form = await db.form.findUniqueOrThrow({ where: { id: copy.id } });
		expect(form).toMatchObject({ title: "Plan a visit (copy)", isOpen: false });
		const cf = await fieldsOf(copy.id);
		expect(cf).toHaveLength(5);
		expect(cf[4].showIf).toEqual({ fieldId: cf[3].id, values: ["yes"] });
	});
});

describe("workflow questions", () => {
	it("an answer adds the person to its workflow (once), only if picked", async () => {
		const bap = await workflowFromTemplate(admin, "next_steps");
		const serve = await workflowFromTemplate(admin, "next_steps");
		const blank = await _createWorkflow(admin, { name: "Empty" });
		const f = await openForm();
		const q = await _addPaletteField(admin, {
			formId: f.id,
			key: "w_checkboxes",
		});
		const tick = await _addPaletteField(admin, {
			formId: f.id,
			key: "w_single",
		});
		await _saveField(admin, {
			id: q.id,
			label: "I'd like to…",
			required: false,
			options: ["Get baptized", "Serve", "Talk to a pastor"],
			workflowMap: { "Get baptized": bap.id, Serve: serve.id, Gone: bap.id },
		});
		// Unknown workflows are refused.
		await expect(
			_saveField(admin, {
				id: tick.id,
				label: "Baptism",
				required: false,
				workflowMap: { yes: "nope" },
			}),
		).rejects.toThrow(ValidationError);
		await _saveField(admin, {
			id: tick.id,
			label: "Yes, I want to be baptized",
			required: false,
			workflowMap: { yes: bap.id },
		});
		const saved = await db.formField.findUniqueOrThrow({ where: { id: q.id } });
		// Answers that aren't choices are dropped from the map.
		expect(saved.workflowMap).toEqual({
			"Get baptized": bap.id,
			Serve: serve.id,
		});
		// A workflow with no steps can be picked but adds nobody.
		await _saveFormSettings(admin, { id: f.id, workflowId: null });

		const { personId } = await _submitForm(null, {
			formId: f.id,
			adult: true,
			answers: {
				[f.first]: "Grace",
				[f.last]: "Hopper",
				[f.email]: "grace@example.test",
				[q.id]: ["Get baptized", "Talk to a pastor"],
				[tick.id]: "yes",
			},
		});
		const cards = await db.workflowCard.findMany({
			where: { personId: personId as string },
			select: { workflowId: true, sourceFormId: true },
		});
		expect(cards).toEqual([{ workflowId: bap.id, sourceFormId: f.id }]);
		expect(blank.id).not.toBe(bap.id);

		// The public page never gets workflow ids.
		const pub = await getPublicForm(f.id);
		expect(JSON.stringify(pub)).not.toContain(bap.id);

		// Lists count it.
		const forms = await listForms(admin);
		expect(forms.find((x) => x.id === f.id)?.automations).toBe(3);
		const wfs = await listWorkflows(admin);
		expect(wfs.find((w) => w.id === bap.id)?.automations).toBe(2);
	});
});

describe("profile fields + conditions on sending", () => {
	it("fills only blank details on a new Visitor record", async () => {
		const f = await openForm();
		const phone = await _addPaletteField(admin, {
			formId: f.id,
			key: "p_phone",
		});
		const addr = await _addPaletteField(admin, {
			formId: f.id,
			key: "p_address",
		});
		const { personId } = await _submitForm(null, {
			formId: f.id,
			adult: true,
			answers: {
				[f.first]: "Ada",
				[f.last]: "Byron",
				[f.email]: "ada@example.test",
				[phone.id]: "979-555-0100",
				[addr.id]: ["1 Main St", "Angleton", "TX", "77515"],
			},
		});
		const p = await db.person.findUniqueOrThrow({
			where: { id: personId as string },
			select: { phone: true, addressLine1: true, city: true, postalCode: true },
		});
		expect(p).toEqual({
			phone: "979-555-0100",
			addressLine1: "1 Main St",
			city: "Angleton",
			postalCode: "77515",
		});
	});

	it("never changes someone else's member profile", async () => {
		const f = await openForm();
		const phone = await _addPaletteField(admin, {
			formId: f.id,
			key: "p_phone",
		});
		const before = await db.person.findUniqueOrThrow({
			where: { id: "seed-person-member" },
			select: { phone: true },
		});
		// Signed in as the member: their own record — only blanks fill.
		await _submitForm(member, {
			formId: f.id,
			answers: {
				[f.first]: "M",
				[f.last]: "M",
				[f.email]: "member@example.test",
				[phone.id]: "000-000-0000",
			},
		});
		const after = await db.person.findUniqueOrThrow({
			where: { id: "seed-person-member" },
			select: { phone: true },
		});
		if (before.phone) expect(after.phone).toBe(before.phone);
		else expect(after.phone).toBe("000-000-0000");
	});

	it("a hidden required question doesn't block sending", async () => {
		const f = await openForm();
		const yes = await _addPaletteField(admin, {
			formId: f.id,
			key: "b_yes_no",
		});
		const t = await _addPaletteField(admin, { formId: f.id, key: "b_text" });
		await _saveField(admin, {
			id: t.id,
			label: "Who invited you?",
			required: true,
			showIf: { fieldId: yes.id, values: ["yes"] },
		});
		const answers = {
			[f.first]: "Ann",
			[f.last]: "Lee",
			[f.email]: "ann@example.test",
		};
		await expect(
			_submitForm(null, {
				formId: f.id,
				adult: true,
				answers: { ...answers, [yes.id]: "no", [t.id]: "sneaky" },
			}),
		).resolves.toBeTruthy();
		await expect(
			_submitForm(null, {
				formId: f.id,
				adult: true,
				answers: { ...answers, [yes.id]: "yes" },
			}),
		).rejects.toThrow();
		const sub = await db.formSubmission.findFirstOrThrow({
			where: { formId: f.id },
		});
		expect(JSON.stringify(sub.answers)).not.toContain("sneaky");
	});
});

describe("submissions table", () => {
	it("one column per question, search, audited look and download", async () => {
		const f = await openForm();
		const t = await _addPaletteField(admin, { formId: f.id, key: "b_text" });
		await _saveField(admin, {
			id: t.id,
			label: "Favorite song",
			required: false,
		});
		for (const [first, song] of [
			["Ann", "=HYPERLINK(1)"],
			["Bo", "Amazing Grace"],
		])
			await _submitForm(null, {
				formId: f.id,
				adult: true,
				answers: {
					[f.first]: first,
					[f.last]: "Lee",
					[f.email]: `${first.toLowerCase()}@example.test`,
					[t.id]: song,
				},
			});
		const table = await listSubmissionTable(admin, f.id);
		expect(table.columns).toEqual([{ id: t.id, label: "Favorite song" }]);
		expect(table.rows.map((r) => r.firstName).sort()).toEqual(["Ann", "Bo"]);
		const found = await listSubmissionTable(admin, f.id, { q: "amazing" });
		expect(found.rows.map((r) => r.firstName)).toEqual(["Bo"]);
		expect(found.total).toBe(2);
		const future = await listSubmissionTable(admin, f.id, {
			from: "2999-01-01",
		});
		expect(future.rows).toEqual([]);
		// Looking is audited at most once per half hour.
		expect(
			await db.auditLog.count({
				where: { action: "form.submissions_listed", entityId: f.id },
			}),
		).toBe(1);
		const csv = await submissionsCsv(admin, f.id);
		expect(csv.filename).toBe("connect-card-responses.csv");
		expect(csv.csv).toContain("First name,Last name,Email,Submitted at");
		expect(csv.csv).toContain("'=HYPERLINK(1)");
		expect(
			await db.auditLog.count({
				where: { action: "form.submissions_exported", entityId: f.id },
			}),
		).toBe(1);
	});
});
