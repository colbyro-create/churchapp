// Custom fields against a real database: who defines, who sees, who edits.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ConflictError,
	ForbiddenError,
	NotFoundError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_createField,
	_setFieldActive,
	_setFieldValues,
	_updateField,
} from "../actions";
import { getProfileFields, listCustomFields } from "../queries";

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
const planner: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "planner",
	personId: "seed-person-planner",
};
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};

beforeEach(resetTestDb);
afterAll(disconnectTestDb);

async function twoFields() {
	const shirt = await _createField(admin, {
		name: "T-shirt size",
		fieldType: "choice",
		options: ["S", "M", "L"],
		memberEditable: true,
	});
	const baptized = await _createField(admin, {
		name: "Baptized",
		fieldType: "yes_no",
	});
	return { shirt: shirt.id, baptized: baptized.id };
}

describe("defining fields", () => {
	it("admin/staff only; names unique; choice needs two choices", async () => {
		await expect(
			_createField(planner, { name: "X", fieldType: "text" }),
		).rejects.toThrow(ForbiddenError);
		await twoFields();
		await expect(
			_createField(admin, { name: "baptized", fieldType: "text" }),
		).rejects.toThrow(ConflictError);
		await expect(
			_createField(admin, { name: "Y", fieldType: "choice", options: ["a"] }),
		).rejects.toThrow();
		expect((await listCustomFields(admin)).map((f) => f.name)).toEqual([
			"T-shirt size",
			"Baptized",
		]);
	});
});

describe("answers", () => {
	it("leaders see every field; the person sees only member-editable ones", async () => {
		const { shirt, baptized } = await twoFields();
		await _setFieldValues(admin, {
			personId: "seed-person-member",
			values: { [shirt]: "M", [baptized]: "yes" },
		});

		const forPlanner = await getProfileFields(planner, "seed-person-member");
		expect(forPlanner.fields.map((f) => [f.name, f.display])).toEqual([
			["T-shirt size", "M"],
			["Baptized", "Yes"],
		]);
		expect(forPlanner.editableIds.sort()).toEqual([baptized, shirt].sort());

		const forSelf = await getProfileFields(member, "seed-person-member");
		expect(forSelf.fields.map((f) => f.name)).toEqual(["T-shirt size"]);
		expect(forSelf.editableIds).toEqual([shirt]);
	});

	it("the person can change their own member-editable answer, not staff fields", async () => {
		const { shirt, baptized } = await twoFields();
		const res = await _setFieldValues(member, {
			personId: "seed-person-member",
			values: { [shirt]: "L" },
		});
		expect(res).toEqual({ changed: 1, errors: {} });
		await expect(
			_setFieldValues(member, {
				personId: "seed-person-member",
				values: { [baptized]: "yes" },
			}),
		).rejects.toThrow(ForbiddenError);
		await expect(
			_setFieldValues(member, {
				personId: "seed-person-pat",
				values: { [shirt]: "S" },
			}),
		).rejects.toThrow(NotFoundError);
	});

	it("bad answers come back as field errors and nothing is saved", async () => {
		const { shirt, baptized } = await twoFields();
		const res = await _setFieldValues(admin, {
			personId: "seed-person-pat",
			values: { [shirt]: "XXL", [baptized]: "yes" },
		});
		expect(res.changed).toBe(0);
		expect(Object.keys(res.errors)).toEqual([shirt]);
		expect(await db.customFieldValue.count()).toBe(0);
	});

	it("blank clears an answer; audit never stores answers", async () => {
		const { shirt } = await twoFields();
		await _setFieldValues(admin, {
			personId: "seed-person-pat",
			values: { [shirt]: "S" },
		});
		await _setFieldValues(admin, {
			personId: "seed-person-pat",
			values: { [shirt]: "" },
		});
		expect(await db.customFieldValue.count()).toBe(0);
		const logs = await db.auditLog.findMany({
			where: { action: "person.custom_fields_updated" },
		});
		expect(logs).toHaveLength(2);
		expect(JSON.stringify(logs.map((l) => l.metadata))).not.toContain('"S"');
	});

	it("archived fields disappear from profiles and can't be answered", async () => {
		const { shirt } = await twoFields();
		await _setFieldActive(admin, { fieldId: shirt, isActive: false });
		const view = await getProfileFields(admin, "seed-person-pat");
		expect(view.fields.map((f) => f.name)).toEqual(["Baptized"]);
		await expect(
			_setFieldValues(admin, {
				personId: "seed-person-pat",
				values: { [shirt]: "S" },
			}),
		).rejects.toThrow(NotFoundError);
		await _updateField(admin, {
			fieldId: shirt,
			name: "Shirt",
			options: ["S", "M"],
			memberEditable: false,
		});
		expect(
			(await listCustomFields(admin, { includeArchived: true })).find(
				(f) => f.id === shirt,
			),
		).toMatchObject({ name: "Shirt", options: ["S", "M"], isActive: false });
	});
});
