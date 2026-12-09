// GET /calendar/share/image?format=post|story|slide&month=YYYY-MM&cal=…
// Draws a month's share image as a PNG (docs/07 § 27). A route handler,
// not a server action, because it returns image bytes for <img> and
// downloads. Needs calendar.view like the calendar itself.

import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { parseMonth, startOfDay, ymd } from "@/modules/calendar/grid";
import { getChurchPlace, listEventsInRange } from "@/modules/calendar/queries";
import { loadShareAssets } from "@/modules/calendar/share/assets";
import { isShareFormat, SHARE_FORMATS } from "@/modules/calendar/share/church";
import { ShareImage } from "@/modules/calendar/share/render";
import { shareQuerySchema } from "@/modules/calendar/share/schema";
import { summarizeMonth } from "@/modules/calendar/share/summary";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
	const user = await getCurrentUser();
	if (!can(user, "calendar.view"))
		return new Response("Forbidden", { status: 403 });

	const sp = req.nextUrl.searchParams;
	const parsed = shareQuerySchema.safeParse({
		format: sp.get("format") ?? "post",
		month: sp.get("month") ?? "",
		cal: sp.getAll("cal"),
		headline: sp.get("headline") ?? "",
		verse: sp.get("verse") ?? "",
	});
	const m = parsed.success ? parseMonth(parsed.data.month) : null;
	if (!parsed.success || !m || !isShareFormat(parsed.data.format)) {
		return new Response("Bad request", { status: 400 });
	}
	const q = parsed.data;
	const { timezone } = await getChurchPlace();
	const from = startOfDay(ymd(m.year, m.month, 1), timezone);
	const to = startOfDay(ymd(m.year, m.month + 1, 1), timezone);
	const events = (
		await listEventsInRange(user, from, to, {
			calendarIds: q.cal.length ? q.cal : undefined,
			// Only approved events go on public posts.
			approvedOnly: true,
		})
	).map((e) => ({
		name: e.name,
		color: e.color,
		allDay: e.allDay,
		startsAt: e.startsAt,
		endsAt: e.endsAt,
	}));

	const size = SHARE_FORMATS[q.format];
	const a = await loadShareAssets();
	const res = new ImageResponse(
		<ShareImage
			format={q.format}
			year={m.year}
			month={m.month}
			tz={timezone}
			events={events}
			lines={summarizeMonth(events, timezone)}
			headline={q.headline || undefined}
			verse={q.verse || undefined}
			markSvg={a.mark}
			patternSvg={a.pattern}
		/>,
		{ width: size.width, height: size.height, fonts: a.fonts },
	);
	res.headers.set("Cache-Control", "private, no-store");
	if (sp.get("download")) {
		res.headers.set(
			"Content-Disposition",
			`attachment; filename="HeartCity-${q.month}-${size.file}.png"`,
		);
	}
	return res;
}
