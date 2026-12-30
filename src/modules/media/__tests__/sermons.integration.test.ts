// Sermons from YouTube against a real database (docs/07 § 116): the sync
// keeps messages only (never livestreams or Shorts), folds a second upload
// into one, matches series, and the members page shows the newest series;
// progress for Continue watching; leader edits need serviceplan.update.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_checkYouTubeNow,
	_saveProgress,
	_setSeriesShown,
	_updateSermon,
} from "../actions";
import {
	getSermonDetail,
	getSermonLibrary,
	listSermonsForLeader,
} from "../queries";
import { claimSync, syncSermons } from "../sync";
import { seriesOf, type Video } from "../youtube";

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

let n = 0;
function vid(title: string, when: string, extra: Partial<Video> = {}): Video {
	n++;
	const id = `vid${String(n).padStart(8, "0")}`;
	return {
		id,
		title,
		publishedAt: new Date(when),
		thumbnail: "",
		description: "",
		series: seriesOf(title),
		...extra,
	};
}

const now = new Date("2026-12-20T15:00:00Z");

beforeEach(async () => {
	await resetTestDb();
	n = 0;
});
afterAll(disconnectTestDb);

describe("syncSermons", () => {
	it("keeps messages, leaves out livestreams + Shorts, folds re-uploads", async () => {
		const feed = [
			vid("The Table pt 1", "2026-11-09T05:00:00Z"),
			vid("The Table | Pt 2", "2026-11-16T05:00:00Z"),
			vid("The Table | pt 5", "2026-12-07T05:27:00Z"),
			vid("The Table | pt 5", "2026-12-07T13:15:00Z"),
			vid("Heart City Live | 10AM", "2026-12-13T15:58:00Z"),
			vid("Clip", "2026-12-13T18:00:00Z", { short: true }),
			vid("Unto us a child is born", "2026-12-14T05:21:00Z"),
		];
		const r = await syncSermons(now, async () => feed);
		expect(r).toMatchObject({ ok: true, added: 4 });
		const rows = await db.sermon.findMany({ orderBy: { publishedAt: "asc" } });
		const kinds = Object.fromEntries(rows.map((x) => [x.youtubeId, x.kind]));
		expect(kinds[feed[2].id]).toBe("duplicate");
		expect(kinds[feed[3].id]).toBe("message");
		expect(kinds[feed[4].id]).toBe("livestream");
		expect(kinds[feed[5].id]).toBe("short");
		// The kept copy is dated by the first upload.
		const kept = rows.find((x) => x.youtubeId === feed[3].id);
		expect(kept?.publishedAt.toISOString()).toBe("2026-12-07T05:27:00.000Z");
		// "The Table" became one series in the Services library.
		const series = await db.sermonSeries.findMany();
		expect(series.map((s) => s.title)).toEqual(["The Table"]);
		expect(kept?.part).toBe(5);

		const lib = await getSermonLibrary(member);
		expect(lib.latest?.title).toBe("Unto us a child is born");
		expect(lib.series).toHaveLength(1);
		expect(lib.series[0].count).toBe(3);
		// Running again adds nothing.
		expect((await syncSermons(now, async () => feed)).added).toBe(0);
	});

	it("matches an existing series by name and uses the planned series for a plain title", async () => {
		const table = await db.sermonSeries.create({
			data: { title: "The table" },
		});
		const advent = await db.sermonSeries.create({ data: { title: "Advent" } });
		const ev = await db.event.create({
			data: {
				name: "Sunday",
				eventType: "service",
				campusId: "seed-campus-main",
				startsAt: new Date("2026-12-13T16:00:00Z"),
				createdByUserId: "seed-user-admin",
			},
		});
		await db.servicePlan.create({
			data: {
				eventId: ev.id,
				title: "Sunday",
				seriesId: advent.id,
				createdByUserId: "seed-user-admin",
			},
		});
		await syncSermons(now, async () => [
			vid("The Table | pt 6", "2026-12-08T05:00:00Z"),
			vid("Hope Has a Name", "2026-12-14T05:00:00Z"),
		]);
		const rows = await db.sermon.findMany({ orderBy: { publishedAt: "asc" } });
		expect(rows[0].seriesId).toBe(table.id);
		expect(rows[1].seriesId).toBe(advent.id);
		expect(await db.sermonSeries.count()).toBe(2);
	});

	it("YouTube down: nothing changes, marked not ok", async () => {
		const r = await syncSermons(now, async () => null);
		expect(r.ok).toBe(false);
		const s = await db.mediaSettings.findUnique({ where: { id: 1 } });
		expect(s?.lastSyncOk).toBe(false);
	});

	it("claimSync lets one caller through every 10 minutes", async () => {
		expect(await claimSync(now)).toBe(true);
		expect(await claimSync(new Date(now.getTime() + 60_000))).toBe(false);
		expect(await claimSync(new Date(now.getTime() + 11 * 60_000))).toBe(true);
	});
});

describe("members page", () => {
	it("shows only the newest N series", async () => {
		await syncSermons(now, async () => [
			vid("Old Series pt 1", "2026-06-01T05:00:00Z"),
			vid("Culture Setters pt 1", "2026-09-01T05:00:00Z"),
			vid("The Table pt 1", "2026-11-09T05:00:00Z"),
		]);
		await _setSeriesShown(admin, { count: 2 });
		const lib = await getSermonLibrary(member);
		expect(lib.series.map((s) => s.title).sort()).toEqual([
			"Culture Setters",
			"The Table",
		]);
		// Old links still open.
		const old = await db.sermon.findFirstOrThrow({
			where: { youtubeTitle: "Old Series pt 1" },
		});
		expect(await getSermonDetail(member, old.youtubeId)).not.toBeNull();
	});

	it("Continue watching + Up next", async () => {
		await syncSermons(now, async () => [
			vid("The Table pt 1", "2026-11-09T05:00:00Z"),
			vid("The Table pt 2", "2026-11-16T05:00:00Z"),
		]);
		const [p1, p2] = await db.sermon.findMany({
			orderBy: { publishedAt: "asc" },
		});
		await _saveProgress(member, {
			sermonId: p1.id,
			seconds: 600,
			duration: 2400,
		});
		let lib = await getSermonLibrary(member);
		expect(lib.continueWatching.map((c) => c.id)).toEqual([p1.youtubeId]);
		expect(lib.continueWatching[0].progress).toBe(25);
		// Someone else's progress is their own.
		expect((await getSermonLibrary(admin)).continueWatching).toEqual([]);

		const d = await getSermonDetail(member, p1.youtubeId);
		expect(d?.startAt).toBe(595);
		expect(d?.next?.id).toBe(p2.youtubeId);

		await _saveProgress(member, {
			sermonId: p1.id,
			seconds: 2400,
			duration: 2400,
		});
		lib = await getSermonLibrary(member);
		expect(lib.continueWatching).toEqual([]);
		const again = await getSermonDetail(member, p1.youtubeId);
		expect(again?.sermon.watched).toBe(true);
		expect(again?.startAt).toBe(0);
	});

	it("can't save progress on a livestream", async () => {
		await syncSermons(now, async () => [
			vid("Heart City Live | 10AM", "2026-12-13T15:58:00Z"),
		]);
		const live = await db.sermon.findFirstOrThrow();
		await expect(
			_saveProgress(member, { sermonId: live.id, seconds: 10, duration: 100 }),
		).rejects.toThrow();
		expect(await getSermonDetail(member, live.youtubeId)).toBeNull();
	});
});

describe("leader edits", () => {
	it("staff edit; members can't", async () => {
		await syncSermons(now, async () => [
			vid("Unto us a child is born", "2026-12-14T05:21:00Z"),
		]);
		const s = await db.sermon.findFirstOrThrow();
		await expect(
			_updateSermon(member, { id: s.id, seriesId: "", show: true }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(listSermonsForLeader(member)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(_checkYouTubeNow(member)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(_setSeriesShown(member, { count: 2 })).rejects.toBeInstanceOf(
			ForbiddenError,
		);

		await _updateSermon(admin, {
			id: s.id,
			title: "Unto Us",
			seriesId: "new",
			newSeries: "Christmas 2026",
			part: "1",
			speaker: "Pastor Ryan",
			passage: "Isaiah 9:6",
			topics: "christmas, hope",
			show: true,
		});
		const d = await getSermonDetail(member, s.youtubeId);
		expect(d?.sermon).toMatchObject({
			title: "Unto Us",
			seriesTitle: "Christmas 2026",
			part: 1,
			speaker: "Pastor Ryan",
			passage: "Isaiah 9:6",
			topics: ["Christmas", "Hope"],
		});
		const after = await db.sermon.findUniqueOrThrow({ where: { id: s.id } });
		expect(after.seriesLocked).toBe(true);

		// Hide it.
		await _updateSermon(admin, { id: s.id, seriesId: "", show: false });
		expect(await getSermonDetail(member, s.youtubeId)).toBeNull();
		expect((await getSermonLibrary(member)).latest).toBeNull();
	});

	it("showing a livestream makes it a message", async () => {
		await syncSermons(now, async () => [
			vid("Heart City Live | Christmas Eve", "2026-12-24T23:00:00Z"),
		]);
		const s = await db.sermon.findFirstOrThrow();
		await _updateSermon(admin, { id: s.id, seriesId: "", show: true });
		expect((await getSermonLibrary(member)).latest?.id).toBe(s.youtubeId);
	});

	it("livestreams never count, even with a sermon-like title", async () => {
		const live = vid("Unto us a child is born", "2026-12-21T04:35:00Z");
		const trimmed = vid("Thus Far | Samuel 4", "2026-12-28T12:52:00Z");
		// Before: the stream got in as a message.
		await syncSermons(now, async () => [live]);
		expect(await db.sermon.count({ where: { kind: "message" } })).toBe(1);
		// Now YouTube says it's a livestream: it comes out; the trimmed
		// video is the latest message.
		const r = await syncSermons(
			now,
			async () => [trimmed, live],
			async () => new Set([live.id]),
		);
		expect(r).toMatchObject({ ok: true, added: 1, livestreamsRemoved: 1 });
		const rows = await db.sermon.findMany({ orderBy: { publishedAt: "asc" } });
		expect(rows.map((x) => [x.youtubeTitle, x.kind])).toEqual([
			["Unto us a child is born", "livestream"],
			["Thus Far | Samuel 4", "message"],
		]);
		expect((await getSermonLibrary(member)).latest?.id).toBe(trimmed.id);
	});

	it("a video renamed after upload stops being a livestream", async () => {
		const v = vid("Heart City Live | 10AM", "2026-12-28T12:52:00Z");
		await syncSermons(now, async () => [v]);
		expect((await db.sermon.findFirstOrThrow()).kind).toBe("livestream");
		const r = await syncSermons(now, async () => [
			{ ...v, title: "Thus Far | Samuel 4", series: "Thus Far" },
		]);
		expect(r.added).toBe(1);
		const row = await db.sermon.findFirstOrThrow({
			include: { series: true },
		});
		expect([row.kind, row.series?.title]).toEqual(["message", "Thus Far"]);
		expect((await getSermonLibrary(member)).latest?.id).toBe(v.id);
	});
});
