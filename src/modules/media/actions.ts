// Sermons page changes (docs/07 § 116).
//
// Permissions (docs/04):
//   save where you got to in a sermon → media.watch (every signed-in account,
//     own progress only)
//   edit a sermon, page settings, check YouTube now → serviceplan.update
//     (the people who run Services and its series library)

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionResult, toActionError } from "@/lib/actions/result";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
	progressSchema,
	seriesShownSchema,
	updateSermonSchema,
} from "./schema";
import { cleanTopics, isFinished, seriesKey } from "./sermon-rules";
import { syncSermons } from "./sync";

// ─── Members: Continue watching ────────────────────────────────────────────

export async function _saveProgress(
	user: AppUser,
	input: unknown,
	now: Date = new Date(),
): Promise<{ finished: boolean }> {
	requirePermission(user, "media.watch");
	const p = progressSchema.parse(input);
	const sermon = await db.sermon.findUnique({
		where: { id: p.sermonId },
		select: { id: true, kind: true, hidden: true },
	});
	if (!sermon || sermon.kind !== "message" || sermon.hidden) {
		throw new NotFoundError("Sermon", p.sermonId);
	}
	const finished = isFinished(p.seconds, p.duration);
	const prev = await db.sermonProgress.findUnique({
		where: { userId_sermonId: { userId: user.id, sermonId: sermon.id } },
		select: { finishedAt: true },
	});
	// Once finished, stays finished (watching it again doesn't un-tick it).
	const finishedAt = prev?.finishedAt ?? (finished ? now : null);
	await db.sermonProgress.upsert({
		where: { userId_sermonId: { userId: user.id, sermonId: sermon.id } },
		create: {
			userId: user.id,
			sermonId: sermon.id,
			seconds: p.seconds,
			duration: p.duration,
			finishedAt,
		},
		update: { seconds: p.seconds, duration: p.duration, finishedAt },
	});
	return { finished: Boolean(finishedAt) };
}

/** Called from the player every so often while a sermon plays. */
export async function saveProgressAction(
	input: unknown,
): Promise<ActionResult<{ finished: boolean }>> {
	try {
		const user = await getCurrentUser();
		return { ok: true, data: await _saveProgress(user, input) };
	} catch (err) {
		return toActionError(err);
	}
}

// ─── Leader app ────────────────────────────────────────────────────────────

export async function _updateSermon(user: AppUser, input: unknown) {
	requirePermission(user, "serviceplan.update");
	const p = updateSermonSchema.parse(input);
	const s = await db.sermon.findUnique({
		where: { id: p.id },
		select: { id: true, kind: true, seriesId: true },
	});
	if (!s) throw new NotFoundError("Sermon", p.id);
	let seriesId: string | null = null;
	if (p.seriesId === "new") {
		const name = p.newSeries;
		if (!name) throw new ValidationError("Type a name for the new series.");
		const key = seriesKey(name);
		const same = (
			await db.sermonSeries.findMany({ select: { id: true, title: true } })
		).find((x) => seriesKey(x.title) === key);
		seriesId =
			same?.id ??
			(
				await db.sermonSeries.create({
					data: { title: name },
					select: { id: true },
				})
			).id;
	} else if (p.seriesId) {
		const found = await db.sermonSeries.findUnique({
			where: { id: p.seriesId },
			select: { id: true },
		});
		if (!found) throw new NotFoundError("SermonSeries", p.seriesId);
		seriesId = found.id;
	}
	await db.sermon.update({
		where: { id: s.id },
		data: {
			title: p.title,
			seriesId,
			// Saved by a leader: later YouTube title changes leave it alone.
			seriesLocked: true,
			part: p.part,
			speaker: p.speaker,
			passage: p.passage,
			topics: cleanTopics(p.topics),
			hidden: !p.show,
			// Showing a livestream / Short / second copy makes it a message.
			...(p.show && s.kind !== "message" ? { kind: "message" as const } : {}),
		},
	});
	return { id: s.id };
}

export async function _setSeriesShown(user: AppUser, input: unknown) {
	requirePermission(user, "serviceplan.update");
	const { count } = seriesShownSchema.parse(input);
	await db.mediaSettings.upsert({
		where: { id: 1 },
		create: { id: 1, seriesShown: count },
		update: { seriesShown: count },
	});
	return { count };
}

export async function _checkYouTubeNow(user: AppUser, now: Date = new Date()) {
	requirePermission(user, "serviceplan.update");
	return syncSermons(now);
}

// ─── Form actions ──────────────────────────────────────────────────────────

const str = (f: FormData, k: string) => {
	const v = f.get(k);
	return typeof v === "string" ? v : "";
};

async function run(
	to: string,
	fn: (user: AppUser) => Promise<string>,
): Promise<never> {
	const user = await getCurrentUser();
	let note = "";
	try {
		note = `done=${encodeURIComponent(await fn(user))}`;
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		note = `msg=${encodeURIComponent(e.error.issues?.[0]?.message ?? e.error.message)}`;
	}
	revalidatePath("/services/sermons", "layout");
	revalidatePath("/my/media", "layout");
	redirect(`${to}${to.includes("?") ? "&" : "?"}${note}`);
}

export async function updateSermonFormAction(formData: FormData) {
	const id = str(formData, "id");
	return run(`/services/sermons/${id}`, async (u) => {
		await _updateSermon(u, {
			id,
			title: str(formData, "title"),
			seriesId: str(formData, "seriesId"),
			newSeries: str(formData, "newSeries"),
			part: str(formData, "part"),
			speaker: str(formData, "speaker"),
			passage: str(formData, "passage"),
			topics: str(formData, "topics"),
			show: str(formData, "show") === "1",
		});
		return "Saved.";
	});
}

export async function setSeriesShownFormAction(formData: FormData) {
	return run("/services/sermons", async (u) => {
		const r = await _setSeriesShown(u, { count: str(formData, "count") });
		return r.count
			? `The app now shows your last ${r.count} series.`
			: "The app now shows every series.";
	});
}

export async function checkYouTubeNowFormAction() {
	return run("/services/sermons", async (u) => {
		const r = await _checkYouTubeNow(u);
		if (!r.ok) return "Couldn't reach YouTube just now. Try again in a minute.";
		const found = r.added
			? `Found ${r.added} new ${r.added === 1 ? "message" : "messages"}.`
			: "Up to date: no new messages on YouTube.";
		const lives = r.livestreamsRemoved ?? 0;
		return lives
			? `${found} Took ${lives} ${lives === 1 ? "livestream" : "livestreams"} out of the sermon library.`
			: found;
	});
}
