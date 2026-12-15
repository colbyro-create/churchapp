// Weekly staff email against a real database (docs/07 § 102).
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { collectDigest, runStaffDigest } from "../send";

const MONDAY = new Date("2026-12-14T15:00:00Z"); // 9am Central
const TUESDAY = new Date("2026-12-15T15:00:00Z");

describe("staff digest", () => {
	beforeEach(async () => {
		await resetTestDb();
	});
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.unstubAllGlobals();
	});
	afterAll(disconnectTestDb);

	it("collects counts without prayer text", async () => {
		await db.prayerRequest.create({
			data: { userId: "seed-user-member", body: "Secret request text" },
		});
		const data = await collectDigest(MONDAY, "America/Chicago");
		expect(data.waiting.prayer).toBeGreaterThanOrEqual(1);
		expect(JSON.stringify(data)).not.toContain("Secret request text");
	});

	it("sends nothing while email is off", async () => {
		vi.stubEnv("RESEND_API_KEY", "");
		expect(await runStaffDigest({ origin: "https://x", now: MONDAY })).toEqual({
			staffDigest: 0,
		});
		expect(await db.staffDigest.count()).toBe(0);
	});

	it("sends on Monday once, to admins and staff only", async () => {
		vi.stubEnv("RESEND_API_KEY", "test-key");
		const sent: string[] = [];
		vi.stubGlobal(
			"fetch",
			vi.fn(async (_url: string, init: { body: string }) => {
				sent.push(JSON.parse(init.body).to[0]);
				return new Response("{}", { status: 200 });
			}),
		);
		expect(
			(await runStaffDigest({ origin: "https://x", now: TUESDAY })).staffDigest,
		).toBe(0);
		const first = await runStaffDigest({ origin: "https://x", now: MONDAY });
		const staff = await db.user.findMany({
			where: { deletedAt: null, role: { in: ["admin", "staff"] } },
			select: { email: true },
		});
		expect(first.staffDigest).toBe(staff.length);
		expect(sent.sort()).toEqual(staff.map((s) => s.email).sort());
		const again = await runStaffDigest({ origin: "https://x", now: MONDAY });
		expect(again.staffDigest).toBe(0);
		expect(await db.staffDigest.count()).toBe(1);
	});
});
