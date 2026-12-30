// Copy new YouTube uploads into the sermons table (docs/07 § 116).
// Runs every morning (the daily cron) and whenever someone opens the app,
// at most every 10 minutes (kickSermonSync). New messages show at once;
// livestreams, Shorts and second uploads of the same message are kept
// out: only YouTube's regular-videos list is read, and anything on the
// channel's livestream list is taken out (docs/07 § 116). Series come from the title ("The Table | pt 5") and are matched
// to — or added to — the Services series library, so its art is used; a
// title with no series takes the series planned for that Sunday, if any.

import "server-only";
import type { Prisma } from "@prisma/client";
import { after } from "next/server";
import { db } from "@/lib/db";
import { partNumber } from "./library";
import {
	classifyVideo,
	DUPLICATE_DAYS,
	isSameMessage,
	seriesKey,
} from "./sermon-rules";
import { loadChannelVideos, loadLivestreamIds } from "./sermons";
import type { Video } from "./youtube";

/** How often an app visit may check YouTube. */
export const SYNC_EVERY_MS = 10 * 60_000;

type Tx = Prisma.TransactionClient;
type Loader = () => Promise<Video[] | null>;
type LiveLoader = () => Promise<Set<string> | null>;

export type SyncResult = {
	ok: boolean;
	added: number;
	livestreamsRemoved?: number;
};

async function settingsRow(tx: Tx | typeof db) {
	return tx.mediaSettings.upsert({
		where: { id: 1 },
		create: { id: 1 },
		update: {},
	});
}

/** Series id for a name from a title: an existing one, or a new one. */
async function seriesFor(
	tx: Tx,
	name: string,
	cache: Map<string, string>,
): Promise<string> {
	const key = seriesKey(name);
	const hit = cache.get(key);
	if (hit) return hit;
	const made = await tx.sermonSeries.create({
		data: { title: name },
		select: { id: true },
	});
	cache.set(key, made.id);
	return made.id;
}

/** The series planned for the Sunday on or before an upload (within a week). */
async function plannedSeries(tx: Tx, at: Date): Promise<string | null> {
	const plan = await tx.servicePlan.findFirst({
		where: {
			deletedAt: null,
			seriesId: { not: null },
			event: {
				deletedAt: null,
				startsAt: { lte: at, gte: new Date(at.getTime() - 7 * 86_400_000) },
			},
		},
		orderBy: { event: { startsAt: "desc" } },
		select: { seriesId: true },
	});
	return plan?.seriesId ?? null;
}

export async function syncSermons(
	now: Date = new Date(),
	load: Loader = loadChannelVideos,
	// Tests pass their own video list; they get no livestream list unless given.
	loadLive: LiveLoader = load === loadChannelVideos
		? loadLivestreamIds
		: async () => null,
): Promise<SyncResult> {
	const [loaded, liveIds] = await Promise.all([
		load(),
		loadLive().catch(() => null),
	]);
	// Livestreams are never sermons, whatever their title.
	const videos = loaded?.filter((v) => !liveIds?.has(v.id)) ?? null;
	if (!videos) {
		await settingsRow(db);
		await db.mediaSettings.update({
			where: { id: 1 },
			data: { lastSyncAt: now, lastSyncOk: false },
		});
		return { ok: false, added: 0 };
	}
	const added = await db.$transaction(
		async (tx) => {
			// One sync at a time.
			await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('sermon-sync'))`;
			const ids = videos.map((v) => v.id);
			const known = new Map(
				(
					await tx.sermon.findMany({
						where: { youtubeId: { in: ids } },
						select: {
							id: true,
							youtubeId: true,
							youtubeTitle: true,
							description: true,
							seriesLocked: true,
							seriesId: true,
							kind: true,
						},
					})
				).map((s) => [s.youtubeId, s]),
			);
			const fresh = videos
				.filter((v) => !known.has(v.id))
				.sort((a, b) => a.publishedAt.getTime() - b.publishedAt.getTime());
			const cache = new Map(
				(
					await tx.sermonSeries.findMany({
						orderBy: { createdAt: "asc" },
						select: { id: true, title: true },
					})
				)
					.reverse()
					.map((s) => [seriesKey(s.title), s.id]),
			);

			let promoted = 0;
			// Titles fixed on YouTube: keep the copy in step.
			for (const v of videos) {
				const k = known.get(v.id);
				if (!k) continue;
				// A regular video first saved as a livestream / Short (e.g.
				// uploaded under its file name, then renamed): a message now.
				const promote =
					(k.kind === "livestream" || k.kind === "short") &&
					classifyVideo(v) === "message";
				if (
					!promote &&
					k.youtubeTitle === v.title &&
					k.description === v.description
				) {
					continue;
				}
				const data: Prisma.SermonUpdateInput = {
					youtubeTitle: v.title,
					description: v.description,
					...(promote ? { kind: "message" as const } : {}),
				};
				if (
					(k.youtubeTitle !== v.title || (promote && !k.seriesId)) &&
					!k.seriesLocked
				) {
					const name = v.series;
					data.part = partNumber(v.title);
					if (name) {
						data.series = {
							connect: { id: await seriesFor(tx, name, cache) },
						};
					}
				}
				await tx.sermon.update({ where: { id: k.id }, data });
				if (promote) promoted++;
			}

			if (!fresh.length) return promoted;
			const earliest = fresh[0].publishedAt.getTime();
			const recent = await tx.sermon.findMany({
				where: {
					kind: "message",
					publishedAt: {
						gte: new Date(earliest - DUPLICATE_DAYS * 86_400_000),
					},
				},
			});
			let count = 0;
			for (const v of fresh) {
				const kind = classifyVideo(v);
				if (kind !== "message") {
					await tx.sermon.create({
						data: {
							youtubeId: v.id,
							youtubeTitle: v.title,
							description: v.description,
							publishedAt: v.publishedAt,
							kind,
						},
					});
					continue;
				}
				// The same message uploaded again: the new copy takes over
				// (with the leader's edits), dated by the first upload.
				const twin = recent.find((r) =>
					isSameMessage(
						{ title: r.youtubeTitle, publishedAt: r.publishedAt },
						v,
					),
				);
				if (twin) {
					await tx.sermon.update({
						where: { id: twin.id },
						data: { kind: "duplicate" },
					});
					const made = await tx.sermon.create({
						data: {
							youtubeId: v.id,
							youtubeTitle: v.title,
							description: v.description,
							publishedAt:
								twin.publishedAt < v.publishedAt
									? twin.publishedAt
									: v.publishedAt,
							kind: "message",
							title: twin.title,
							seriesId: twin.seriesId,
							seriesLocked: twin.seriesLocked,
							part: twin.part,
							speaker: twin.speaker,
							passage: twin.passage,
							topics: twin.topics,
							hidden: twin.hidden,
						},
					});
					recent.splice(recent.indexOf(twin), 1, made);
					continue;
				}
				const seriesId = v.series
					? await seriesFor(tx, v.series, cache)
					: await plannedSeries(tx, v.publishedAt);
				const made = await tx.sermon.create({
					data: {
						youtubeId: v.id,
						youtubeTitle: v.title,
						description: v.description,
						publishedAt: v.publishedAt,
						kind: "message",
						seriesId,
						part: partNumber(v.title),
					},
				});
				recent.push(made);
				count++;
			}
			return count + promoted;
		},
		{ timeout: 30_000 },
	);
	// Livestreams that got in before (titled like a message): out again.
	let livestreamsRemoved = 0;
	if (liveIds?.size) {
		({ count: livestreamsRemoved } = await db.sermon.updateMany({
			where: {
				youtubeId: { in: [...liveIds] },
				kind: { in: ["message", "duplicate"] },
			},
			data: { kind: "livestream" },
		}));
	}
	await settingsRow(db);
	await db.mediaSettings.update({
		where: { id: 1 },
		data: { lastSyncAt: now, lastSyncOk: true },
	});
	return { ok: true, added, livestreamsRemoved };
}

/**
 * Claim the next check: true for exactly one caller once the last check is
 * older than SYNC_EVERY_MS (or there's never been one).
 */
export async function claimSync(now: Date = new Date()): Promise<boolean> {
	const cutoff = new Date(now.getTime() - SYNC_EVERY_MS);
	const rows = await db.$queryRaw<Array<{ id: number }>>`
		INSERT INTO media_settings (id, last_sync_at) VALUES (1, ${now})
		ON CONFLICT (id) DO UPDATE SET last_sync_at = ${now}
		WHERE media_settings.last_sync_at IS NULL
		   OR media_settings.last_sync_at < ${cutoff}
		RETURNING id`;
	return rows.length > 0;
}

/**
 * From a page: check YouTube after the page is sent, at most every 10
 * minutes. When there are no sermons yet at all, check right away so the
 * very first visit isn't empty.
 */
export async function kickSermonSync(): Promise<void> {
	try {
		if (!(await claimSync())) return;
		const any = await db.sermon.count({ where: { kind: "message" } });
		if (!any) {
			await syncSermons();
			return;
		}
		after(async () => {
			try {
				await syncSermons();
			} catch (err) {
				console.error(
					"sermon sync failed",
					err instanceof Error ? err.message : err,
				);
			}
		});
	} catch (err) {
		console.error(
			"sermon sync kick failed",
			err instanceof Error ? err.message : err,
		);
	}
}
