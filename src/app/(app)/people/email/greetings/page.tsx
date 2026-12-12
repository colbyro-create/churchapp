// Birthday + anniversary emails (docs/07 § 67): write them once, turn them
// on, and the daily job sends them each morning. Adults only.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { emailEnabled } from "@/lib/email/send";
import {
	saveGreetingFormAction,
	testGreetingFormAction,
} from "@/modules/church-email/actions";
import { getGreetingSettings } from "@/modules/church-email/queries";
import {
	BODY_MAX,
	GREETING_DEFAULTS,
	PLACEHOLDER_HELP,
	SUBJECT_MAX,
} from "@/modules/church-email/rules";
import { formatUpcomingDay } from "@/modules/dashboard/dates";
import {
	areaCls,
	Done,
	fieldCls,
	Msg,
} from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Birthday & anniversary emails" };

export default async function GreetingsPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "email.greetings")) notFound();
	const { msg, done } = await searchParams;
	const now = new Date();
	const settings = await getGreetingSettings(user, now);
	const today = new Date(
		`${now.toLocaleDateString("en-CA", { timeZone: "America/Chicago" })}T12:00:00Z`,
	);

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href="/people/email"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Email
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">
					Birthday &amp; anniversary emails
				</h1>
				<p className="text-muted-foreground text-sm">
					Write each one once and turn it on. It goes out on the morning of the
					day, from info@heartcitychurch.net, to adults with an email. Children
					never get one, and anyone can turn these off from the link at the
					bottom.
				</p>
			</div>
			{!emailEnabled() ? (
				<p className="rounded-2xl border border-hc-sun/60 bg-hc-sun/15 p-3 text-sm">
					Email isn't switched on yet. These start once the Resend key and the
					daily job (CRON_SECRET) are set up in Vercel.
				</p>
			) : null}
			<Msg msg={msg} />
			<Done msg={done} />

			{settings.map((g) => {
				const d = GREETING_DEFAULTS[g.kind];
				return (
					<section
						key={g.kind}
						id={g.kind}
						className="flex scroll-mt-24 flex-col gap-3 rounded-2xl border border-border bg-card p-4"
					>
						<div className="flex items-start justify-between gap-3">
							<div>
								<h2 className="font-semibold">{d.label}</h2>
								<p className="text-muted-foreground text-xs">{d.help}</p>
							</div>
							<span
								className={`shrink-0 rounded-full px-2.5 py-0.5 font-medium text-xs ${
									g.enabled
										? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
										: "bg-muted text-muted-foreground"
								}`}
							>
								{g.enabled ? "On" : "Off"}
							</span>
						</div>
						<form
							action={saveGreetingFormAction}
							className="flex flex-col gap-3"
						>
							<input type="hidden" name="kind" value={g.kind} />
							<label className="flex cursor-pointer items-center gap-2 text-sm">
								<input
									type="checkbox"
									name="enabled"
									defaultChecked={g.enabled}
								/>
								Send this email automatically
							</label>
							<label className="flex flex-col gap-1">
								<span className="font-medium text-sm">Subject</span>
								<input
									name="subject"
									required
									maxLength={SUBJECT_MAX}
									defaultValue={g.subject}
									className={fieldCls}
								/>
							</label>
							<label className="flex flex-col gap-1">
								<span className="font-medium text-sm">Message</span>
								<textarea
									name="body"
									required
									maxLength={BODY_MAX}
									rows={9}
									defaultValue={g.body}
									className={areaCls}
								/>
								<span className="text-muted-foreground text-xs">
									{PLACEHOLDER_HELP[g.kind]}
								</span>
							</label>
							<div className="flex flex-wrap gap-2">
								<Button type="submit">Save</Button>
								<Button
									type="submit"
									variant="outline"
									formAction={testGreetingFormAction}
								>
									Send me a test
								</Button>
							</div>
						</form>
						<div className="border-border border-t pt-3 text-sm">
							<p className="text-muted-foreground text-xs">
								{g.sentThisYear} sent this year.
								{g.upcoming.length ? " Coming up this week:" : ""}
							</p>
							{g.upcoming.length ? (
								<ul className="mt-1 flex flex-col gap-0.5">
									{g.upcoming.slice(0, 15).map((p) => (
										<li key={p.id} className="flex gap-2">
											<span className="w-20 shrink-0 text-muted-foreground">
												{formatUpcomingDay(p.daysAway, today)}
											</span>
											<Link
												href={`/people/${p.id}`}
												className="hover:underline"
											>
												{p.name}
											</Link>
										</li>
									))}
									{g.upcoming.length > 15 ? (
										<li className="text-muted-foreground text-xs">
											and {g.upcoming.length - 15} more
										</li>
									) : null}
								</ul>
							) : null}
						</div>
					</section>
				);
			})}
		</main>
	);
}
