// Set up → Publish (docs/07 §§ 97, 108): Private (a draft only leaders see
// and can test), Link only (not listed; anyone with the link) or Public
// (listed in the members app). Once live: close or reopen sign-ups; back to
// Private only while nobody has signed up. Turning sign-ups off / deleting
// sits at the bottom.

import { CheckCircle2, Circle, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { VisibilityChoice } from "@/components/visibility-choice";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	deleteRegistrationFormAction,
	setRegistrationClosedFormAction,
	setRegistrationVisibilityFormAction,
} from "@/modules/registrations/actions";
import { AboutForm } from "@/modules/registrations/components/about-form";
import { regVisibility } from "@/modules/registrations/info";
import { getRegistrationConfig } from "@/modules/registrations/queries";
import { getSetupOverview } from "@/modules/registrations/setup-queries";
import { whenFields } from "@/modules/registrations/when";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Publish · Registration" };

export default async function PublishPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ saved?: string; done?: string; msg?: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const sp = await searchParams;
	const [o, r, { timezone }] = await Promise.all([
		getSetupOverview(user, id),
		getRegistrationConfig(user, id),
		getChurchPlace(),
	]);
	if (!o || !r) notFound();
	const base = `/registrations/${id}/configuration`;
	const here = `${base}/publish`;
	const todo = o.steps.filter((s) => s.key !== "publish" && !s.done);
	const draft = o.facts.draft;
	const vis = regVisibility({
		publishedAt: draft ? null : new Date(0),
		showInApp: r.showInApp,
	});

	return (
		<>
			{sp.done === "public" || sp.done === "published" ? (
				<p
					role="status"
					className="flex items-center gap-2 rounded-2xl bg-hc-teal/15 p-3"
				>
					<CheckCircle2 className="size-5" aria-hidden /> Public. It's listed in
					the members app and people can sign up.
				</p>
			) : sp.done === "link" ? (
				<p
					role="status"
					className="flex items-center gap-2 rounded-2xl bg-hc-teal/15 p-3"
				>
					<CheckCircle2 className="size-5" aria-hidden /> Link only. Send the
					link to the people you want; it isn't listed in the members app.
				</p>
			) : sp.done === "private" || sp.done === "draft" ? (
				<p role="status" className="rounded-2xl bg-hc-sun/30 p-3">
					Private. Only leaders can see it.
				</p>
			) : null}
			{sp.msg ? (
				<p
					role="alert"
					className="rounded-2xl bg-destructive/10 p-3 text-destructive"
				>
					{sp.msg}
				</p>
			) : null}
			{sp.saved ? (
				<p
					role="status"
					className="flex items-center gap-2 rounded-2xl bg-hc-teal/15 p-3 text-sm"
				>
					<CheckCircle2 className="size-4" aria-hidden /> Saved.
				</p>
			) : null}

			<section
				className={`flex flex-col gap-3 rounded-3xl p-4 sm:p-5 ${
					draft ? "bg-hc-sun/15 ring-1 ring-hc-sun/50" : "bg-hc-teal/10"
				}`}
			>
				<h3 className="font-bold font-heading text-xl">
					{draft
						? "Private — ready to open sign-ups?"
						: o.facts.isClosed
							? "Sign-ups are closed"
							: vis === "link"
								? "Link only — open to anyone with the link"
								: "It's live in the members app"}
				</h3>
				{draft ? (
					todo.length ? (
						<>
							<p className="text-muted-foreground">
								You can publish now and finish these later:
							</p>
							<ul className="flex flex-col gap-1.5">
								{todo.map((s) => (
									<li key={s.key}>
										<Link
											href={`${base}${s.path}`}
											className="flex min-h-11 items-center gap-2 rounded-xl px-2 font-medium hover:bg-muted"
										>
											<Circle
												className="size-4 text-muted-foreground"
												aria-hidden
											/>
											{s.label}
											<span className="text-muted-foreground text-sm">
												· {s.summary}
											</span>
										</Link>
									</li>
								))}
							</ul>
						</>
					) : (
						<p className="text-muted-foreground">Everything's set.</p>
					)
				) : (
					<p className="text-muted-foreground">
						{o.taken === 1
							? "1 person has signed up."
							: `${o.taken} people have signed up.`}
					</p>
				)}
				<form
					action={setRegistrationVisibilityFormAction}
					className="flex flex-col gap-3"
				>
					<input type="hidden" name="id" value={id} />
					<VisibilityChoice
						name="visibility"
						defaultValue={vis}
						help={{
							private:
								"Only leaders see it. Open it in the members app and do a test sign-up.",
							link: "Not listed in the members app. Anyone with the link can sign up.",
							public: "Listed under sign-ups in the members app.",
						}}
						disabled={
							o.taken > 0 && !draft
								? [
										{
											value: "private",
											why: "People have signed up. Remove test sign-ups on the roster first, or close sign-ups.",
										},
									]
								: []
						}
					/>
					<div className="flex flex-wrap gap-2">
						<Button
							type="submit"
							size="lg"
							className={
								draft
									? "bg-hc-teal-dark text-white hover:bg-hc-teal-dark/90"
									: ""
							}
						>
							Save
						</Button>
						<Link
							href={`/my/signups/${id}`}
							className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-5 font-semibold hover:bg-muted"
						>
							<ExternalLink className="size-4" aria-hidden />
							Open in the members app
						</Link>
					</div>
				</form>
				{draft ? null : (
					<form action={setRegistrationClosedFormAction}>
						<input type="hidden" name="id" value={id} />
						<input
							type="hidden"
							name="isClosed"
							value={o.facts.isClosed ? "false" : "true"}
						/>
						<input type="hidden" name="back" value={here} />
						<Button type="submit" size="lg" variant="outline">
							{o.facts.isClosed ? "Reopen sign-ups" : "Close sign-ups"}
						</Button>
					</form>
				)}
			</section>

			<section className="flex flex-col gap-3">
				<AboutForm
					parts={["visibility"]}
					back={here}
					submitLabel="Save"
					connectedEvent={r.event ? r.event.name : null}
					initial={{
						id: r.id,
						name: r.name ?? "",
						description: r.description ?? "",
						location: r.location ?? "",
						...whenFields(
							{ startsAt: r.startsAt, endsAt: r.endsAt, allDay: r.allDay },
							timezone,
						),
						showInApp: r.showInApp,
						guestsAllowed: r.guestsAllowed,
						featured: r.featured,
					}}
				/>
			</section>

			<section
				id="delete"
				className="flex flex-col gap-3 rounded-3xl border border-destructive/40 p-4"
			>
				<h3 className="font-bold font-heading text-destructive">
					{r.eventId ? "Turn off sign-ups" : "Delete registration"}
				</h3>
				<p className="text-sm">
					{r.eventId
						? "The sign-up page goes away. If you turn sign-ups back on later, everyone who signed up is still there."
						: "The registration and its sign-up page go away. Who signed up is kept in the records."}
				</p>
				<form action={deleteRegistrationFormAction}>
					<input type="hidden" name="id" value={r.id} />
					<Button type="submit" variant="outline" className="text-destructive">
						{r.eventId ? "Turn off sign-ups" : "Delete registration"}
					</Button>
				</form>
			</section>
		</>
	);
}
