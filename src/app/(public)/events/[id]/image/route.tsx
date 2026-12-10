// GET /events/[id]/image?format=square|story[&download=1]
// One event's share image (docs/07 § 32). Public events: anyone (link
// previews use it). Other events: signed-in people with calendar.view, so
// leaders can preview before a calendar goes public.

import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { getChurchPlace, getEvent } from "@/modules/calendar/queries";
import { loadShareAssets } from "@/modules/calendar/share/assets";
import { getEventSignups } from "@/modules/registrations/queries";
import {
	EVENT_IMAGE_FORMATS,
	EventShareImage,
	isEventImageFormat,
} from "@/modules/sharing/event-image";
import { slugify } from "@/modules/sharing/ics";
import { getPublicEvent } from "@/modules/sharing/public";

export const runtime = "nodejs";

async function privateEvent(id: string) {
	try {
		const user = await getCurrentUser();
		if (!can(user, "calendar.view")) return null;
		const e = await getEvent(user, id);
		return e && e.approvalStatus !== "rejected" ? e : null;
	} catch {
		return null;
	}
}

export async function GET(
	req: NextRequest,
	{ params }: { params: Promise<{ id: string }> },
) {
	const { id } = await params;
	const format = req.nextUrl.searchParams.get("format") ?? "square";
	if (!isEventImageFormat(format)) {
		return new Response("Bad request", { status: 400 });
	}
	const pub = await getPublicEvent(id);
	const e = pub ?? (await privateEvent(id));
	if (!e) return new Response("Not found", { status: 404 });

	const { timezone } = await getChurchPlace();
	const signups = await getEventSignups(id);
	const a = await loadShareAssets();
	const size = EVENT_IMAGE_FORMATS[format];
	const res = new ImageResponse(
		<EventShareImage
			format={format}
			name={e.name}
			startsAt={e.startsAt}
			endsAt={e.endsAt}
			allDay={e.allDay}
			location={e.location}
			calendarName={e.calendarName}
			color={e.color}
			tz={timezone}
			signupLine={signups?.window.open ? "Sign-ups open now" : undefined}
			markSvg={a.mark}
			patternSvg={a.pattern}
		/>,
		{ width: size.width, height: size.height, fonts: a.fonts },
	);
	res.headers.set(
		"Cache-Control",
		pub ? "public, max-age=300, s-maxage=900" : "private, no-store",
	);
	if (req.nextUrl.searchParams.get("download")) {
		res.headers.set(
			"Content-Disposition",
			`attachment; filename="HeartCity-${slugify(e.name)}-${size.file}.png"`,
		);
	}
	return res;
}
