// Services access follows teams automatically, and admins can set it by
// hand (docs/07 § 96). Real database.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import { type AppUser, appUserById } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
	_addPosition,
	_addVolunteer,
	_removeVolunteer,
} from "@/modules/scheduling/actions";
import { listTeams } from "@/modules/scheduling/queries";
import {
	_addTeamLeader,
	_removeTeamLeader,
} from "@/modules/scheduling/team-actions";
import { myLedTeams } from "@/modules/scheduling/team-queries";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _setServicesAccess } from "../services-access-actions";
import { getServicesAccess } from "../services-access-queries";

const admin: AppUser = {
	clerkId: null,
	firstName: "A",
	lastName: "D",
	email: "a@d",
	campusId: "seed-campus-main",
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const WORSHIP = "seed-ministry-worship";
const VOCALS = "seed-position-vocalist";
const PAT = "seed-person-pat";
const load = async () => (await appUserById("u-pat")) as AppUser;

beforeEach(async () => {
	await resetTestDb();
	await db.user.create({
		data: {
			id: "u-pat",
			email: "pat-a@test.local",
			firstName: "Pat",
			lastName: "N",
			role: "member",
			person: { connect: { id: PAT } },
		},
	});
	await db.positionVolunteer.deleteMany({ where: { personId: PAT } });
});

afterAll(disconnectTestDb);

describe("automatic access", () => {
	it("team leader spot gives leader access; removing takes it away", async () => {
		let pat = await load();
		expect(pat.ledTeamIds).toEqual([]);
		await expect(listTeams(pat)).rejects.toBeInstanceOf(ForbiddenError);

		await _addVolunteer(admin, { positionId: VOCALS, personId: PAT });
		pat = await load();
		// Team member: own schedule, no team controls.
		expect(can(pat, "assignment.claim")).toBe(true);
		await expect(listTeams(pat)).rejects.toBeInstanceOf(ForbiddenError);

		await _addTeamLeader(admin, { teamId: WORSHIP, personId: PAT });
		pat = await load();
		expect(pat.ledTeamIds).toEqual([WORSHIP]);
		expect((await listTeams(pat)).map((t) => t.id)).toEqual([WORSHIP]);
		await _addPosition(pat, { teamId: WORSHIP, name: "Keys" });

		await _removeTeamLeader(admin, { teamId: WORSHIP, personId: PAT });
		pat = await load();
		expect(pat.ledTeamIds).toEqual([]);
		await expect(
			_addPosition(pat, { teamId: WORSHIP, name: "Bass" }),
		).rejects.toBeInstanceOf(ForbiddenError);

		await _removeVolunteer(admin, { positionId: VOCALS, personId: PAT });
		const page = await getServicesAccess(admin, "u-pat");
		expect(page?.positions).toEqual([]);
		expect(page?.summary).toMatch(/^No Services access yet/);
	});
});

describe("hand-set access", () => {
	it("admins only; audited; admins can't be limited", async () => {
		await expect(
			_setServicesAccess(await load(), { userId: "u-pat", level: "full" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_setServicesAccess(admin, { userId: "seed-user-admin", level: "none" }),
		).rejects.toBeInstanceOf(ValidationError);
		await _setServicesAccess(admin, { userId: "u-pat", level: "full" });
		expect(
			await db.auditLog.count({
				where: { action: "user.services_access_changed" },
			}),
		).toBe(1);
	});

	it("full lets a member run every team", async () => {
		await _setServicesAccess(admin, { userId: "u-pat", level: "full" });
		const pat = await load();
		expect((await listTeams(pat)).length).toBeGreaterThan(1);
		expect(can(pat, "serviceplan.assign")).toBe(true);
		await _addPosition(pat, { teamId: "seed-ministry-kids", name: "Helper" });
	});

	it("team member only switches a leader's rights off", async () => {
		await _addTeamLeader(admin, { teamId: WORSHIP, personId: PAT });
		await _setServicesAccess(admin, { userId: "u-pat", level: "member" });
		const pat = await load();
		expect(pat.ledTeamIds).toEqual([]);
		expect(await myLedTeams(pat)).toEqual([]);
		await expect(
			_addPosition(pat, { teamId: WORSHIP, name: "Keys" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		const page = await getServicesAccess(admin, "u-pat");
		expect(page?.summary).toMatch(/switched off/);

		await _setServicesAccess(admin, { userId: "u-pat", level: "auto" });
		expect((await load()).ledTeamIds).toEqual([WORSHIP]);
	});
});
