// Heart City Present step 3 (docs/07 § 127) — server side of the live link,
// message bar, nursery calls, sermon notes, Pencil marks and looks.
//
// Permissions:
//   present.view  — run Sunday: post/read the live screen, send remote
//                   commands, show/dismiss messages, save own Pencil marks.
//   present.edit  — write sermon notes, looks (themes), CCLI licence,
//                   import songs, ESV look-up.
//   checkin.run   — the kids station can call a parent to the screen
//                   (security code + room only — never a child's name).

import "server-only";
import { Prisma } from "@prisma/client";
import { audit } from "@/lib/audit/log";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { fromCampusLocal } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { toCsv } from "@/modules/people-export/csv";
import {
	COMMAND_TTL_MS,
	commandSchema,
	MAX_ANNOTATION_BYTES,
	MAX_STATE_BYTES,
	normalizeAnnotations,
	type RemoteCommand,
} from "./live-rules";
import {
	ccliReportSchema,
	ccliSchema,
	esvSchema,
	idOnlySchema,
	importSongSchema,
	macrosSchema,
	messageStatusSchema,
	midiSchema,
	planIdSchema,
	quickTitleSchema,
	saveAnnotationsSchema,
	saveSermonSchema,
	screensSchema,
	sendCommandSchema,
	syncOperatorSchema,
	syncRemoteSchema,
	themesSchema,
} from "./live-schema";
import { normalizeMacros } from "./macros";
import { normalizeMidi } from "./midi";
import { cleanMessage, nurseryText } from "./overlays";
import { QUICK_TITLE_DEFAULT } from "./quick";
import { normalizeScreens } from "./screens";
import { normalizeSermon } from "./sermon";
import { parseSongSelect } from "./songselect";
import { normalizeThemes } from "./themes";

async function planExists(planId: string) {
	const p = await db.servicePlan.findFirst({
		where: { id: planId, deletedAt: null },
		select: { id: true },
	});
	if (!p) throw new NotFoundError("That service wasn't found.");
}

export type OperatorSync = {
	/** Highest command id seen — send it back next time. */
	lastId: number;
	commands: { id: number; command: RemoteCommand }[];
	messages: {
		id: string;
		text: string;
		status: "waiting" | "shown";
		fromStation: boolean;
		createdAt: string;
	}[];
	remoteSeenAt: string | null;
};

/**
 * The Present computer, about once a second: posts what's on screen (only
 * when it changed) and picks up remote commands + waiting messages.
 * `after: -1` on the first call skips commands sent before it opened.
 */
export async function _syncOperator(
	user: AppUser,
	input: unknown,
): Promise<OperatorSync> {
	requirePermission(user, "present.view");
	const v = syncOperatorSchema.parse(input);
	await planExists(v.planId);
	if (v.state !== undefined) {
		const json = JSON.stringify(v.state);
		if (json.length > MAX_STATE_BYTES)
			throw new ValidationError("That screen is too big to share.");
		const state = v.state as Prisma.InputJsonValue;
		await db.presentLive.upsert({
			where: { planId: v.planId },
			create: { planId: v.planId, state, version: 1 },
			update: { state, version: { increment: 1 } },
		});
	}
	const [cmds, maxRow, msgs, live] = await Promise.all([
		v.after < 0
			? Promise.resolve([])
			: db.presentCommand.findMany({
					where: { planId: v.planId, id: { gt: v.after } },
					orderBy: { id: "asc" },
					take: 20,
					select: { id: true, kind: true, payload: true },
				}),
		v.after < 0
			? db.presentCommand.findFirst({
					where: { planId: v.planId },
					orderBy: { id: "desc" },
					select: { id: true },
				})
			: Promise.resolve(null),
		db.presentMessage.findMany({
			where: { status: { in: ["waiting", "shown"] } },
			orderBy: { createdAt: "asc" },
			take: 10,
			select: {
				id: true,
				text: true,
				status: true,
				checkinId: true,
				createdAt: true,
			},
		}),
		db.presentLive.findUnique({
			where: { planId: v.planId },
			select: { remoteSeenAt: true },
		}),
	]);
	const commands: OperatorSync["commands"] = [];
	for (const c of cmds) {
		const parsed = commandSchema.safeParse({
			...((c.payload as object | null) ?? {}),
			kind: c.kind,
		});
		if (parsed.success) commands.push({ id: c.id, command: parsed.data });
	}
	return {
		lastId: v.after < 0 ? (maxRow?.id ?? 0) : (cmds.at(-1)?.id ?? v.after),
		commands,
		messages: msgs.map((m) => ({
			id: m.id,
			text: m.text,
			status: m.status === "shown" ? "shown" : "waiting",
			fromStation: !!m.checkinId,
			createdAt: m.createdAt.toISOString(),
		})),
		remoteSeenAt: live?.remoteSeenAt?.toISOString() ?? null,
	};
}

/** iPad / phone: the latest screen (only if it changed since `version`). */
export async function _syncRemote(user: AppUser, input: unknown) {
	requirePermission(user, "present.view");
	const v = syncRemoteSchema.parse(input);
	const row = await db.presentLive
		.update({
			where: { planId: v.planId },
			data: { remoteSeenAt: new Date() },
			select: { state: true, version: true, updatedAt: true },
		})
		.catch((e: unknown) => {
			if (
				e instanceof Prisma.PrismaClientKnownRequestError &&
				e.code === "P2025"
			)
				return null;
			throw e;
		});
	if (!row) return { version: 0, state: null, operatorAt: null };
	return {
		version: row.version,
		state: row.version === v.version ? null : row.state,
		operatorAt: row.updatedAt.toISOString(),
	};
}

export async function _sendCommand(user: AppUser, input: unknown) {
	requirePermission(user, "present.view");
	const v = sendCommandSchema.parse(input);
	await planExists(v.planId);
	const { kind, ...payload } = v.command;
	const [row] = await db.$transaction([
		db.presentCommand.create({
			data: {
				planId: v.planId,
				kind,
				payload: Object.keys(payload).length
					? (payload as Prisma.InputJsonValue)
					: Prisma.DbNull,
				createdByUserId: user.id,
			},
			select: { id: true },
		}),
		db.presentCommand.deleteMany({
			where: { createdAt: { lt: new Date(Date.now() - COMMAND_TTL_MS) } },
		}),
	]);
	return row;
}

// ─── Message bar ───────────────────────────────────────────────────────────

/** Operator: put a waiting message up, or mark it done. */
export async function _setMessageStatus(user: AppUser, input: unknown) {
	requirePermission(user, "present.view");
	const v = messageStatusSchema.parse(input);
	const now = new Date();
	const res = await db.presentMessage.updateMany({
		where: { id: v.id, status: { not: "done" } },
		data:
			v.status === "shown"
				? { status: "shown", shownAt: now }
				: { status: "done", doneAt: now },
	});
	if (!res.count) throw new NotFoundError("That message is already done.");
	return { id: v.id };
}

/**
 * Kids station: "Parent of A4K7, please come to the kids area — Nursery".
 * The child must be checked in today and not picked up. One call per child
 * every 2 minutes. Audited (it's about a child).
 */
export async function _callParent(user: AppUser, input: unknown) {
	requirePermission(user, "checkin.run");
	const { id } = idOnlySchema.parse(input);
	const c = await db.checkin.findFirst({
		where: { id, pending: false, checkedOutAt: null },
		select: {
			id: true,
			securityCode: true,
			room: { select: { name: true } },
			session: { select: { startsAt: true } },
		},
	});
	if (!c) throw new NotFoundError("That child isn't checked in right now.");
	const ageMs = Date.now() - c.session.startsAt.getTime();
	if (ageMs > 18 * 60 * 60 * 1000)
		throw new ValidationError("That check-in is from another day.");
	const recent = await db.presentMessage.findFirst({
		where: {
			checkinId: c.id,
			createdAt: { gt: new Date(Date.now() - 2 * 60 * 1000) },
		},
		select: { id: true },
	});
	if (recent)
		throw new ValidationError(
			"Already sent — it's on the list for the screen.",
		);
	const msg = await db.presentMessage.create({
		data: {
			text: nurseryText(c.securityCode, c.room?.name ?? null),
			code: c.securityCode,
			room: c.room?.name ?? null,
			checkinId: c.id,
			requestedByUserId: user.id,
		},
		select: { id: true },
	});
	await audit({
		actorUserId: user.id,
		action: "present.parent_called",
		entityType: "Checkin",
		entityId: c.id,
	});
	return msg;
}

/** Operator: a typed message (kept so the station list stays honest). */
export async function _addMessage(user: AppUser, text: string) {
	requirePermission(user, "present.view");
	const clean = cleanMessage(text);
	if (!clean) throw new ValidationError("Type a message first.");
	return db.presentMessage.create({
		data: {
			text: clean,
			status: "shown",
			shownAt: new Date(),
			requestedByUserId: user.id,
		},
		select: { id: true, text: true },
	});
}

// ─── Sermon notes + Pencil ─────────────────────────────────────────────────

export async function _saveSermon(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = saveSermonSchema.parse(input);
	const item = await db.servicePlanItem.findFirst({
		where: { id: v.planItemId, plan: { deletedAt: null } },
		select: { id: true, itemType: true },
	});
	if (!item) throw new NotFoundError("That item wasn't found.");
	if (item.itemType === "song" || item.itemType === "header")
		throw new ValidationError("Sermon notes go on a sermon or talk item.");
	const sermon = normalizeSermon(v.sermon);
	const data = {
		sermon: sermon.steps.length
			? (sermon as unknown as Prisma.InputJsonValue)
			: Prisma.DbNull,
		updatedByUserId: user.id,
	};
	await db.presentItem.upsert({
		where: { planItemId: item.id },
		create: { planItemId: item.id, ...data },
		update: data,
	});
	return { steps: sermon.steps.length };
}

/** Own marks only — nobody else ever reads them. */
export async function _saveAnnotations(user: AppUser, input: unknown) {
	requirePermission(user, "present.view");
	const v = saveAnnotationsSchema.parse(input);
	const item = await db.servicePlanItem.findFirst({
		where: { id: v.planItemId, plan: { deletedAt: null } },
		select: { id: true },
	});
	if (!item) throw new NotFoundError("That item wasn't found.");
	const data = normalizeAnnotations(v.data);
	if (JSON.stringify(data).length > MAX_ANNOTATION_BYTES)
		throw new ValidationError("Too many marks on this item — clear some.");
	const json = data as unknown as Prisma.InputJsonValue;
	await db.presentAnnotation.upsert({
		where: { userId_planItemId: { userId: user.id, planItemId: item.id } },
		create: { userId: user.id, planItemId: item.id, data: json },
		update: { data: json },
	});
	return { strokes: data.strokes.length };
}

export async function getMyAnnotations(user: AppUser, planId: string) {
	requirePermission(user, "present.view");
	planIdSchema.parse({ planId });
	const rows = await db.presentAnnotation.findMany({
		where: { userId: user.id, planItem: { planId } },
		select: { planItemId: true, data: true },
	});
	return Object.fromEntries(
		rows.map((r) => [r.planItemId, normalizeAnnotations(r.data)]),
	);
}

// ─── Looks, licence, songs, ESV ────────────────────────────────────────────

export async function _saveThemes(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = themesSchema.parse(input);
	const themes = normalizeThemes(v.themes) as unknown as Prisma.InputJsonValue;
	await db.presentSettings.upsert({
		where: { id: "main" },
		create: { id: "main", themes },
		update: { themes },
	});
	return { ok: true };
}

/** Screens + screen setups (docs/07 § 132). */
export async function _saveScreens(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = screensSchema.parse(input);
	const data = normalizeScreens(v.data);
	const json = data as unknown as Prisma.InputJsonValue;
	await db.presentSettings.upsert({
		where: { id: "main" },
		create: { id: "main", screens: json },
		update: { screens: json },
	});
	return data;
}

/** Show buttons (docs/07 § 132). An empty list is allowed (no buttons). */
export async function _saveMacros(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = macrosSchema.parse(input);
	const macros = normalizeMacros(v.macros);
	const json = macros as unknown as Prisma.InputJsonValue;
	await db.presentSettings.upsert({
		where: { id: "main" },
		create: { id: "main", macros: json },
		update: { macros: json },
	});
	return { macros };
}

/** Tracks link cue map (docs/07 § 133). */
export async function _saveMidi(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = midiSchema.parse(input);
	const midi = normalizeMidi(v.data);
	const json = midi as unknown as Prisma.InputJsonValue;
	await db.presentSettings.upsert({
		where: { id: "main" },
		create: { id: "main", midi: json },
		update: { midi: json },
	});
	return midi;
}

export async function _setCcliLicense(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = ccliSchema.parse(input);
	await db.presentSettings.upsert({
		where: { id: "main" },
		create: { id: "main", ccliLicense: v.license },
		update: { ccliLicense: v.license },
	});
	return { license: v.license };
}

/** Rename the always-there quick show (docs/07 § 129); blank = default. */
export async function _setQuickTitle(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = quickTitleSchema.parse(input);
	await db.presentSettings.upsert({
		where: { id: "main" },
		create: { id: "main", quickTitle: v.title },
		update: { quickTitle: v.title },
	});
	return { title: v.title ?? QUICK_TITLE_DEFAULT };
}

/** Paste a SongSelect copy → a new song (or an error saying what's missing). */
export async function _importSong(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = importSongSchema.parse(input);
	const p = parseSongSelect(v.text);
	if (!p.title) throw new ValidationError("We couldn't find the song title.");
	if (!p.lyrics) throw new ValidationError("We couldn't find any lyrics.");
	if (p.ccliNumber) {
		const dup = await db.song.findFirst({
			where: { ccliNumber: p.ccliNumber, deletedAt: null },
			select: { id: true, title: true },
		});
		if (dup)
			throw new ValidationError(
				`"${dup.title}" is already in the library with that CCLI number.`,
			);
	}
	return db.song.create({
		data: {
			title: p.title,
			author: p.author,
			ccliNumber: p.ccliNumber,
			lyrics: p.lyrics,
			sequence: p.sequence,
		},
		select: { id: true },
	});
}

export type EsvFetch = (url: string, init: RequestInit) => Promise<Response>;

/**
 * ESV text for a reference, from the ESV API (needs ESV_API_KEY in Vercel).
 * Returns plain verses with numbers, no headings or footnotes.
 */
export async function _lookUpEsv(
	user: AppUser,
	input: unknown,
	fetcher: EsvFetch = fetch,
	key = process.env.ESV_API_KEY,
): Promise<{ text: string; reference: string }> {
	requirePermission(user, "present.edit");
	const v = esvSchema.parse(input);
	if (!key)
		throw new ValidationError(
			"ESV look-up isn't set up yet — ask an admin to add ESV_API_KEY.",
		);
	const q = new URLSearchParams({
		q: v.ref,
		"include-headings": "false",
		"include-footnotes": "false",
		"include-short-copyright": "false",
		"include-passage-references": "false",
		"include-verse-numbers": "true",
	});
	const res = await fetcher(`https://api.esv.org/v3/passage/text/?${q}`, {
		headers: { Authorization: `Token ${key}` },
		cache: "no-store",
	});
	if (!res.ok)
		throw new ValidationError("The ESV site didn't answer — try again.");
	const body = (await res.json()) as {
		canonical?: string;
		passages?: string[];
	};
	const text = (body.passages ?? [])
		.join("\n")
		.replace(/\[(\d+)\]\s*/g, "$1 ")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
	if (!text) throw new ValidationError("We couldn't find that passage.");
	return { text: text.slice(0, 4000), reference: body.canonical ?? v.ref };
}

// ─── CCLI report ───────────────────────────────────────────────────────────

export type CcliRow = {
	songId: string;
	title: string;
	author: string | null;
	ccliNumber: string | null;
	times: number;
	lastUsed: Date;
};

/**
 * Songs put on screen between two church dates (inclusive): every service
 * in that range whose song item isn't hidden in Present. What CCLI asks
 * churches to report.
 */
export async function getCcliReport(
	user: AppUser,
	input: { from: string; to: string },
): Promise<CcliRow[]> {
	requirePermission(user, "present.edit");
	const v = ccliReportSchema.parse(input);
	const { timezone } = await getChurchPlace();
	const start = fromCampusLocal(`${v.from}T00:00`, timezone);
	const end = new Date(
		fromCampusLocal(`${v.to}T00:00`, timezone).getTime() + 24 * 60 * 60 * 1000,
	);
	const items = await db.servicePlanItem.findMany({
		where: {
			itemType: "song",
			refSongId: { not: null },
			plan: { deletedAt: null, event: { startsAt: { gte: start, lt: end } } },
			OR: [{ slides: { is: null } }, { slides: { is: { hidden: false } } }],
		},
		select: {
			refSong: {
				select: { id: true, title: true, author: true, ccliNumber: true },
			},
			plan: { select: { event: { select: { startsAt: true } } } },
		},
		take: 5000,
	});
	const by = new Map<string, CcliRow>();
	for (const it of items) {
		const s = it.refSong;
		if (!s) continue;
		const at = it.plan.event.startsAt;
		const row = by.get(s.id);
		if (row) {
			row.times += 1;
			if (at > row.lastUsed) row.lastUsed = at;
		} else
			by.set(s.id, {
				songId: s.id,
				title: s.title,
				author: s.author,
				ccliNumber: s.ccliNumber,
				times: 1,
				lastUsed: at,
			});
	}
	return [...by.values()].sort(
		(a, b) => b.times - a.times || a.title.localeCompare(b.title),
	);
}

export async function _ccliReportCsv(
	user: AppUser,
	input: { from: string; to: string },
) {
	const rows = await getCcliReport(user, input);
	const csv = toCsv([
		["Song", "Author", "CCLI Song #", "Times used"],
		...rows.map((r) => [
			r.title,
			r.author ?? "",
			r.ccliNumber ?? "",
			String(r.times),
		]),
	]);
	return { csv, filename: `ccli-songs-${input.from}-to-${input.to}.csv` };
}
