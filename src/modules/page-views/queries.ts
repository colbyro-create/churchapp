// Members app page views report (docs/07 § 110). Counts per day only:
// nobody can see who looked at what.
import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { regInfo } from "@/modules/registrations/info";
import { dayKey, lastDays, sectionOf } from "./keys";

export const REPORT_DAYS = [7, 30, 90] as const;
export type ReportDays = (typeof REPORT_DAYS)[number];

export type ViewsReport = {
	days: string[];
	/** Views per day, same order as `days`. */
	daily: number[];
	/** Signed-in people who opened the app, per day. */
	visitors: number[];
	total: number;
	previousTotal: number;
	uniqueVisitors: number;
	sections: { label: string; views: number }[];
	top: { key: string; label: string; kind: string; views: number }[];
};

export async function getViewsReport(
	user: AppUser,
	opts: { days: ReportDays; timezone: string; now?: Date },
): Promise<ViewsReport> {
	requirePermission(user, "views.read");
	const now = opts.now ?? new Date();
	const days = lastDays(now, opts.days, opts.timezone);
	const first = days[0] ?? dayKey(now, opts.timezone);
	const prevFirst = dayKey(
		new Date(now.getTime() - (opts.days * 2 - 1) * 86_400_000),
		opts.timezone,
	);

	const [rows, prev, visitDays, uniq] = await Promise.all([
		db.pageViewDay.findMany({
			where: { day: { gte: first } },
			select: { day: true, key: true, views: true },
		}),
		db.pageViewDay.aggregate({
			where: { day: { gte: prevFirst, lt: first } },
			_sum: { views: true },
		}),
		db.appVisitDay.groupBy({
			by: ["day"],
			where: { day: { gte: first } },
			_count: { _all: true },
		}),
		db.appVisitDay.findMany({
			where: { day: { gte: first } },
			distinct: ["userId"],
			select: { userId: true },
		}),
	]);

	const perDay = new Map<string, number>();
	const perKey = new Map<string, number>();
	const perSection = new Map<string, number>();
	let total = 0;
	for (const r of rows) {
		total += r.views;
		perDay.set(r.day, (perDay.get(r.day) ?? 0) + r.views);
		perKey.set(r.key, (perKey.get(r.key) ?? 0) + r.views);
		const s = sectionOf(r.key);
		perSection.set(s, (perSection.get(s) ?? 0) + r.views);
	}
	const visitMap = new Map(visitDays.map((v) => [v.day, v._count._all]));

	const itemKeys = [...perKey.entries()]
		.filter(([k]) => k.includes(":"))
		.sort((a, b) => b[1] - a[1])
		.slice(0, 15);
	const names = await nameKeys(itemKeys.map(([k]) => k));

	return {
		days,
		daily: days.map((d) => perDay.get(d) ?? 0),
		visitors: days.map((d) => visitMap.get(d) ?? 0),
		total,
		previousTotal: prev._sum.views ?? 0,
		uniqueVisitors: uniq.length,
		sections: [...perSection.entries()]
			.map(([label, views]) => ({ label, views }))
			.sort((a, b) => b.views - a.views),
		top: itemKeys.map(([key, views]) => ({
			key,
			views,
			kind: sectionOf(key),
			label: names.get(key) ?? "Removed",
		})),
	};
}

/** "event:abc" → the event's name, and so on. Children are never named
 * here: these are events, groups, sign-ups and pages only. */
async function nameKeys(keys: string[]): Promise<Map<string, string>> {
	const ids = (kind: string) =>
		keys
			.filter((k) => k.startsWith(`${kind}:`))
			.map((k) => k.slice(kind.length + 1));
	const [events, groups, regs, pages] = await Promise.all([
		db.event.findMany({
			where: { id: { in: ids("event") } },
			select: { id: true, name: true },
		}),
		db.group.findMany({
			where: { id: { in: ids("group") } },
			select: { id: true, name: true },
		}),
		db.registration.findMany({
			where: { id: { in: ids("signup") } },
			include: { event: true },
		}),
		db.churchPage.findMany({
			where: { id: { in: ids("page") } },
			select: { id: true, title: true },
		}),
	]);
	const out = new Map<string, string>();
	for (const e of events) out.set(`event:${e.id}`, e.name);
	for (const g of groups) out.set(`group:${g.id}`, g.name);
	for (const r of regs) out.set(`signup:${r.id}`, regInfo(r).name);
	for (const p of pages) out.set(`page:${p.id}`, p.title);
	return out;
}
