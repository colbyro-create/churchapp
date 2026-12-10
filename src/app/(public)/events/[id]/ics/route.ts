// GET /events/[id]/ics — "Add to my calendar" for one public event.

import { siteOrigin } from "@/lib/site-origin";
import { getChurchPlace } from "@/modules/calendar/queries";
import { buildIcs, slugify } from "@/modules/sharing/ics";
import { getPublicEvent } from "@/modules/sharing/public";

export async function GET(
	_req: Request,
	{ params }: { params: Promise<{ id: string }> },
) {
	const { id } = await params;
	const e = await getPublicEvent(id);
	if (!e) return new Response("Not found", { status: 404 });
	const { timezone } = await getChurchPlace();
	const origin = await siteOrigin();
	const body = buildIcs({
		name: e.name,
		tz: timezone,
		now: new Date(),
		events: [{ ...e, url: `${origin}/events/${e.id}` }],
	});
	return new Response(body, {
		headers: {
			"Content-Type": "text/calendar; charset=utf-8",
			"Content-Disposition": `attachment; filename="${slugify(e.name)}.ics"`,
			"Cache-Control": "public, max-age=300",
		},
	});
}
