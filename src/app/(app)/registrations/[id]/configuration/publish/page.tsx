// Set up → Publish (docs/07 § 97): who can see it, then one button that
// puts it in the members app. Until then it's a draft only leaders see.
// Once live: close or reopen sign-ups, or take it back to a draft while
// nobody has signed up. Turning sign-ups off / deleting sits at the bottom.

import { CheckCircle2, Circle, Rocket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	deleteRegistrationFormAction,
	publishRegistrationFormAction,
	setRegistrationClosedFormAction,
} from "@/modules/registrations/actions";
import { AboutForm } from "@/modules/registrations/components/about-form";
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

	return (
		<>
			{sp.done === "published" ? (
				<p
					role="status"
					className="flex items-center gap-2 rounded-2xl bg-hc-teal/15 p-3"
				>
					<CheckCircle2 className="size-5" aria-hidden /> Published. People can
					sign up in the members app now.
				</p>
			) : sp.done === "draft" ? (
				<p role="status" className="rounded-2xl bg-hc-sun/30 p-3">
					Back to a draft. Only leaders can see it.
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
						? "Ready to open sign-ups?"
						: o.facts.isClosed
							? "Sign-ups are closed"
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
				<div className="flex flex-wrap gap-2">
					{draft ? (
						<form action={publishRegistrationFormAction}>
							<input type="hidden" name="id" value={id} />
							<input type="hidden" name="published" value="true" />
							<Button
								type="submit"
								size="lg"
								className="bg-hc-coral text-white hover:bg-hc-coral/90"
							>
								<Rocket className="size-5" aria-hidden /> Publish to the members
								app
							</Button>
						</form>
					) : (
						<>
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
							{o.taken === 0 ? (
								<form action={publishRegistrationFormAction}>
									<input type="hidden" name="id" value={id} />
									<input type="hidden" name="published" value="false" />
									<Button type="submit" size="lg" variant="ghost">
										Back to a draft
									</Button>
								</form>
							) : null}
						</>
					)}
				</div>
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
