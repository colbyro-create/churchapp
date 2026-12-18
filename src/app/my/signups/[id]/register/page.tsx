// Register (members app, docs/07 § 56): the step-by-step form. Your name
// and email fill in for you; pick family members for each spot.

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { PreviewBanner } from "@/components/visibility-choice";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { addChildHref } from "@/modules/congregation/components/household-picker";
import { RegisterFlow } from "@/modules/registrations/components/register-flow";
import { getSignupPage } from "@/modules/registrations/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Register" };

export default async function MyRegisterPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const s = await getSignupPage(user, id);
	if (!s) notFound();
	const back = `/my/signups/${s.id}`;
	if (!s.window.open || !s.contact) redirect(back);
	const inIds = new Set(s.mine.map((m) => m.personId));
	const people = s.family.filter((m) => !inIds.has(m.id));
	// Grown-ups can add a child to their household and come straight back.
	const canAdd = !!s.family.find((m) => m.isSelf)?.householdId;
	const here = `/my/signups/${s.id}/register`;

	return (
		<div className="flex flex-col gap-4">
			<BackLink href={back}>{s.event.name}</BackLink>
			{can(user, "registration.view") && s.visibility === "private" ? (
				<PreviewBanner value="private" what="this sign-up" />
			) : null}
			<div className="-mx-4 border-border border-b bg-muted/40 px-4 py-3 sm:mx-0 sm:rounded-2xl">
				<p className="font-medium text-sm">{s.event.name}</p>
			</div>
			<RegisterFlow
				kind="member"
				registrationId={s.id}
				selections={s.selections}
				questions={s.questions}
				registrationQuestions={s.registrationQuestions}
				waitlistEnabled={s.waitlistEnabled}
				confirmationMessage={s.confirmationMessage}
				money={s.money}
				forms={s.forms}
				doneHref={back}
				people={people}
				contact={s.contact}
				profileHref="/my/profile/edit"
				addPersonHref={canAdd ? addChildHref(here) : null}
			/>
		</div>
	);
}
