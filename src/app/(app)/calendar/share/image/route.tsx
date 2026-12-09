// GET /calendar/share/image?format=post|story|slide&month=YYYY-MM&cal=…
// Draws a month's share image as a PNG (docs/07 § 27). A route handler,
// not a server action, because it returns image bytes for <img> and
// downloads. Needs calendar.view like the calendar itself.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { parseMonth, startOfDay, ymd } from "@/modules/calendar/grid";
import { getChurchPlace, listEventsInRange } from "@/modules/calendar/queries";
import { isShareFormat, SHARE_FORMATS } from "@/modules/calendar/share/church";
import { ShareImage } from "@/modules/calendar/share/render";
import { shareQuerySchema } from "@/modules/calendar/share/schema";
import { summarizeMonth } from "@/modules/calendar/share/summary";

export const runtime = "nodejs";

let assets: Promise<{
	fonts: {
		name: string;
		data: Buffer;
		weight: 400 | 600 | 700 | 800;
		style: "normal" | "italic";
	}[];
	mark: string;
	pattern: string;
}> | null = null;

function loadAssets() {
	assets ??= (async () => {
		const f = (n: string) => readFile(join(process.cwd(), "assets/fonts", n));
		const svg = async (n: string) =>
			`data:image/svg+xml;base64,${(await readFile(join(process.cwd(), "public/brand", n))).toString("base64")}`;
		const [m8, m7, i4, i6, s6, mark, pattern] = await Promise.all([
			f("montserrat-latin-800-normal.woff"),
			f("montserrat-latin-700-normal.woff"),
			f("inter-latin-400-normal.woff"),
			f("inter-latin-600-normal.woff"),
			f("source-serif-4-latin-600-italic.woff"),
			svg("hc-mark-teal.svg"),
			svg("hc-pattern-tile.svg"),
		]);
		return {
			fonts: [
				{ name: "Montserrat", data: m8, weight: 800, style: "normal" },
				{ name: "Montserrat", data: m7, weight: 700, style: "normal" },
				{ name: "Inter", data: i4, weight: 400, style: "normal" },
				{ name: "Inter", data: i6, weight: 600, style: "normal" },
				{ name: "Source Serif", data: s6, weight: 600, style: "italic" },
			],
			mark,
			pattern,
		};
	})();
	return assets;
}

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
	const a = await loadAssets();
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
