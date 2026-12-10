// GET /feeds/church.ics — every public calendar in one feed.
// GET /feeds/<calendarId>.ics — one public calendar.
// Subscribe from iPhone / Google / Outlook (docs/07 § 32). Covers the last
// 30 days through the next year; phones re-check about hourly.

import { db } from "@/lib/db";
import { siteOrigin } from "@/lib/site-origin";
import { getChurchPlace } from "@/modules/calendar/queries";
import { buildIcs } from "@/modules/sharing/ics";
import { listPublicEvents } from "@/modules/sharing/public";

const DAY = 24 * 3600 * 1000;

export async function GET(
	_req: Request,
	{ params }: { params: Promise<{ file: string }> },
) {
	const { file } = await params;
	const m = /^([\w-]{1,64})\.ics$/.exec(file);
	if (!m) return new Response("Not found", { status: 404 });
	const key = m[1];
	let name = "Heart City Church";
	let calendarId: string | undefined;
	if (key !== "church") {
		const cal = await db.calendar.findFirst({
			where: { id: key, isPublic: true, isActive: true },
			select: { id: true, name: true },
		});
		if (!cal) return new Response("Not found", { status: 404 });
		name = `Heart City Church · ${cal.name}`;
		calendarId = cal.id;
	}
	const now = new Date();
	const events = await listPublicEvents(
		new Date(now.getTime() - 30 * DAY),
		new Date(now.getTime() + 366 * DAY),
		{ calendarId, take: 2000 },
	);
	const { timezone } = await getChurchPlace();
	const origin = await siteOrigin();
	const body = buildIcs({
		name,
		tz: timezone,
		now,
		events: events.map((e) => ({ ...e, url: `${origin}/events/${e.id}` })),
	});
	return new Response(body, {
		headers: {
			"Content-Type": "text/calendar; charset=utf-8",
			"Cache-Control": "public, max-age=300, s-maxage=900",
		},
	});
}
