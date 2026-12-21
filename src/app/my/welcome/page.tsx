// First-time welcome (docs/07 § 104): three quick steps — your info, your
// family, app alerts — so records fill themselves in. Any step can be
// skipped; Finish (or "Not now" on Home) stops the Home card.

import { BellRing, Check, UserPlus, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { pillLink } from "@/components/big-tabs";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { getMyFamily } from "@/modules/congregation/queries";
import { hasAlertsOn } from "@/modules/congregation/welcome";
import { finishWelcomeFormAction } from "@/modules/congregation/welcome-actions";
import {
	nextStep,
	parseStep,
	stepsDone,
	WELCOME_STEPS,
	type WelcomeStep,
} from "@/modules/congregation/welcome-rules";
import { NotificationsToggle } from "@/modules/notifications/components/notifications-toggle";
import { pushPublicKey } from "@/modules/notifications/config";
import { updateMyInfoFormAction } from "@/modules/people/actions";
import { PersonForm } from "@/modules/people/components/person-form";
import { SaveError } from "@/modules/people/components/save-error";
import { getPerson } from "@/modules/people/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Welcome" };

const LABEL: Record<WelcomeStep, string> = {
	you: "About you",
	family: "Your family",
	alerts: "Alerts",
};
/** Short words for the step chips, so they fit on a phone. */
const SHORT: Record<WelcomeStep, string> = {
	you: "You",
	family: "Family",
	alerts: "Alerts",
};

export default async function WelcomePage({
	searchParams,
}: {
	searchParams: Promise<{ step?: string; error?: string }>;
}) {
	const user = await getCurrentUser();
	if (!user.personId) redirect("/my");
	const sp = await searchParams;
	const step = parseStep(sp.step);
	const [person, family, alertsOn] = await Promise.all([
		getPerson(user, user.personId),
		getMyFamily(user),
		hasAlertsOn(user),
	]);
	if (!person) redirect("/my");
	const done = stepsDone({
		phone: person.phone,
		birthdate: person.birthdate,
		familySize: family?.members.length ?? 1,
		alertsOn,
	});
	const next = nextStep(step);
	const nextHref = next ? `/my/welcome?step=${next}` : null;
	const key = pushPublicKey();

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-6">
			<header className="flex flex-col gap-3">
				<p className="font-semibold text-hc-accent">
					Welcome to the Heart City app
				</p>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					{LABEL[step]}
				</h1>
				<ol className="grid grid-cols-3 gap-2" aria-label="Steps">
					{WELCOME_STEPS.map((s, i) => (
						<li key={s}>
							<Link
								href={`/my/welcome?step=${s}`}
								aria-current={s === step ? "step" : undefined}
								className={`flex min-h-12 items-center gap-2 rounded-2xl px-3 font-semibold text-sm ${
									s === step
										? "bg-hc-teal-dark text-white"
										: "bg-muted text-muted-foreground"
								}`}
							>
								<span
									className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs ${
										done[s] ? "bg-hc-teal text-hc-deep" : "bg-background/40"
									}`}
								>
									{done[s] ? (
										<Check className="size-4" aria-label="done" />
									) : (
										i + 1
									)}
								</span>
								<span className="truncate">{SHORT[s]}</span>
							</Link>
						</li>
					))}
				</ol>
			</header>

			{step === "you" ? (
				<section className="flex flex-col gap-3">
					<p className="text-lg">
						Add your phone and birthday so your leaders can reach you and we can
						celebrate with you.
					</p>
					<SaveError code={sp.error} />
					{can(user, "people.update", {
						id: person.id,
						userId: person.userId,
					}) ? (
						<PersonForm
							mode="own"
							action={updateMyInfoFormAction}
							values={{
								...person,
								campusId: person.campus.id,
								membershipStatusId: person.membershipStatus?.id ?? null,
							}}
							campuses={[]}
							statuses={[]}
							submitLabel="Save and continue"
							cancelHref="/my/welcome?step=family"
							cancelLabel="Skip"
							returnTo="/my/welcome?step=family"
							errorTo="/my/welcome?step=you"
						/>
					) : null}
				</section>
			) : null}

			{step === "family" ? (
				<section className="flex flex-col gap-4">
					<p className="text-lg">
						Add your kids so you can sign them up for events and check them in
						on Sunday.
					</p>
					<div className="hc-card flex flex-col gap-3 p-5">
						<p className="flex items-center gap-2 font-bold font-heading text-xl">
							<UsersRound
								className="size-6 text-hc-accent"
								aria-hidden="true"
							/>
							{family?.household?.name ?? "Your family"}
						</p>
						<ul className="flex flex-wrap gap-2">
							{(family?.members ?? []).map((m) => (
								<li
									key={m.id}
									className="rounded-full bg-muted px-3 py-1.5 font-medium"
								>
									{m.nickname || m.firstName}
									{m.isMe ? " (you)" : ""}
								</li>
							))}
						</ul>
						<div className="flex flex-wrap gap-2">
							{family?.canAddChild ? (
								<Link
									href={`/my/family/add-child?back=${encodeURIComponent("/my/welcome?step=family")}`}
									className={pillLink}
								>
									<UserPlus aria-hidden="true" />
									Add a child
								</Link>
							) : null}
							<Link href="/my/family" className={pillLink}>
								Open my family
							</Link>
						</div>
						<p className="text-muted-foreground text-sm">
							A spouse or another grown-up? Ask the church office to add them to
							your family.
						</p>
					</div>
				</section>
			) : null}

			{step === "alerts" ? (
				<section className="flex flex-col gap-4">
					<p className="flex items-start gap-3 text-lg">
						<BellRing
							className="mt-1 size-6 shrink-0 text-hc-accent"
							aria-hidden="true"
						/>
						Get an alert on this phone when you&rsquo;re scheduled to serve,
						when someone posts in your groups, and for reminders.
					</p>
					<div className="hc-card p-5">
						{key ? (
							<NotificationsToggle publicKey={key} />
						) : (
							<p className="text-muted-foreground">
								App alerts aren&rsquo;t turned on for the church yet. You can
								turn them on later from your profile.
							</p>
						)}
					</div>
				</section>
			) : null}

			<div className="flex flex-wrap items-center gap-3">
				{nextHref && step !== "you" ? (
					<Button asChild size="lg">
						<Link href={nextHref}>Next</Link>
					</Button>
				) : null}
				{step === "alerts" ? (
					<form action={finishWelcomeFormAction}>
						<Button type="submit" size="lg">
							Finish
						</Button>
					</form>
				) : (
					<form action={finishWelcomeFormAction}>
						<Button type="submit" variant="ghost" size="lg">
							Not now
						</Button>
					</form>
				)}
			</div>
		</main>
	);
}
