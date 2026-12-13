// Add plans (docs/07 § 59, § 81): pick the service type, first day, how
// many (one a week, or every 2–4 weeks), time, sermon series and a template.
// The template's order and team needs are copied into every plan.

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { checkinEventsForType } from "@/modules/attendance/queries";
import { addDays, weekday } from "@/modules/calendar/grid";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	Field,
	fieldCls,
	Msg,
} from "@/modules/service-planning/components/plan-ui";
import { MAX_PLANS_AT_ONCE } from "@/modules/service-planning/plan-rules";
import { newPlanFormAction } from "@/modules/service-planning/plans-actions";
import {
	listServiceTypes,
	listTemplatesFor,
} from "@/modules/service-planning/plans-queries";
import { seriesChoices } from "@/modules/service-planning/series-queries";
import { TOPIC_MAX } from "@/modules/service-planning/series-schema";

export const metadata: Metadata = { title: "Add plans" };
export const dynamic = "force-dynamic";

export default async function NewPlanPage({
	searchParams,
}: {
	searchParams: Promise<{ type?: string; day?: string; msg?: string }>;
}) {
	const sp = await searchParams;
	const user = await getCurrentUser();
	if (!can(user, "serviceplan.create")) redirect("/services");
	const types = await listServiceTypes(user);
	if (types.length === 0) {
		redirect(
			can(user, "servicetype.manage") ? "/services/types/new" : "/services",
		);
	}
	const type = types.find((t) => t.id === sp.type) ?? types[0];
	if (!type) redirect("/services");
	const [templates, { timezone }, series, checkinEvents] = await Promise.all([
		listTemplatesFor(user, type.id),
		getChurchPlace(),
		seriesChoices(user),
		checkinEventsForType(user, type.id),
	]);
	const today = formatInCampusTz(
		new Date(),
		timezone,
		"inputDatetimeLocal",
	).slice(0, 10);
	// Default to the next Sunday.
	const nextSunday = addDays(today, (7 - weekday(today)) % 7 || 7);
	const day =
		sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) ? sp.day : nextSunday;

	return (
		<main className="mx-auto flex w-full max-w-lg flex-col gap-6">
			<div>
				<BackLink href="/services">Services</BackLink>
				<h1 className="font-heading font-extrabold text-2xl tracking-tight">
					Add plans
				</h1>
			</div>

			{types.length > 1 ? (
				<nav aria-label="Service type" className="flex flex-wrap gap-2">
					{types.map((t) => (
						<Link
							key={t.id}
							href={`/services/new?type=${t.id}&day=${day}`}
							aria-current={t.id === type.id ? "page" : undefined}
							className={`rounded-full border px-3 py-1 text-sm ${t.id === type.id ? "border-hc-teal bg-hc-teal/10 font-medium" : "hover:bg-muted"}`}
						>
							{t.name}
						</Link>
					))}
				</nav>
			) : null}

			<Msg msg={sp.msg} />

			<form
				action={newPlanFormAction}
				className="flex flex-col gap-4 rounded-2xl border bg-card p-4"
			>
				<input type="hidden" name="serviceTypeId" value={type.id} />
				<input
					type="hidden"
					name="back"
					value={`/services/new?type=${type.id}`}
				/>
				<p className="font-semibold">{type.name}</p>
				<div className="grid gap-4 sm:grid-cols-2">
					<Field label="How many" htmlFor="np-count">
						<select
							id="np-count"
							name="count"
							defaultValue="1"
							className={fieldCls}
						>
							{Array.from({ length: MAX_PLANS_AT_ONCE }, (_, i) => i + 1).map(
								(n) => (
									<option key={n} value={n}>
										{n === 1 ? "1 plan" : `${n} plans`}
									</option>
								),
							)}
						</select>
					</Field>
					<Field label="How often" htmlFor="np-every">
						<select
							id="np-every"
							name="everyWeeks"
							defaultValue="1"
							className={fieldCls}
						>
							<option value="1">Every week</option>
							<option value="2">Every 2 weeks</option>
							<option value="3">Every 3 weeks</option>
							<option value="4">Every 4 weeks</option>
						</select>
					</Field>
					<Field label="Starting on" htmlFor="np-day">
						<input
							id="np-day"
							name="day"
							type="date"
							required
							defaultValue={day}
							className={fieldCls}
						/>
					</Field>
					<Field label="Time" htmlFor="np-time">
						<input
							id="np-time"
							name="time"
							type="time"
							required
							defaultValue={type.defaultTime ?? "10:00"}
							className={fieldCls}
						/>
					</Field>
				</div>
				<Field
					label="Template"
					htmlFor="np-tpl"
					hint="Copied into every plan: the order of service and how many people each position needs."
				>
					<select
						id="np-tpl"
						name="templateId"
						defaultValue={templates[0]?.id ?? ""}
						className={fieldCls}
					>
						<option value="">Blank plan</option>
						{templates.map((t) => (
							<option key={t.id} value={t.id}>
								{t.name}
							</option>
						))}
					</select>
				</Field>
				<Field
					label="Sermon series (optional)"
					htmlFor="np-series"
					hint="Brings the series art and title along."
				>
					<select id="np-series" name="seriesId" className={fieldCls}>
						<option value="">No series</option>
						{series.map((x) => (
							<option key={x.id} value={x.id}>
								{x.title}
							</option>
						))}
					</select>
				</Field>
				<Field
					label="This week's topic (optional)"
					htmlFor="np-topic"
					hint="Only used when adding one plan."
				>
					<input
						id="np-topic"
						name="topic"
						maxLength={TOPIC_MAX}
						placeholder="e.g. Bread for the journey"
						className={fieldCls}
					/>
				</Field>
				<Field
					label="Title (optional)"
					htmlFor="np-title"
					hint={`Leave blank to call it “${type.name}”.`}
				>
					<input
						id="np-title"
						name="title"
						maxLength={200}
						placeholder="Christmas Play"
						className={fieldCls}
					/>
				</Field>
				{checkinEvents.length ? (
					<label className="flex items-start gap-3 rounded-xl border p-3">
						<input type="hidden" name="checkinsShown" value="1" />
						<input
							type="checkbox"
							name="checkinsOn"
							defaultChecked
							className="mt-1 size-4 accent-[var(--color-hc-teal)]"
						/>
						<span className="flex flex-col">
							<span className="font-medium">Take check-ins & headcounts</span>
							<span className="text-muted-foreground text-xs">
								Kids check-in, parent pre-check and usher headcounts for{" "}
								{checkinEvents.map((e) => e.name).join(", ")}. Untick for a
								service you don't want counted.
							</span>
						</span>
					</label>
				) : null}
				<p className="text-muted-foreground text-sm">
					A date that already has a {type.name} plan at the same time is
					skipped.
				</p>
				<Button type="submit" className="self-start">
					Add plans
				</Button>
			</form>
		</main>
	);
}
