// Register (members app, docs/07 § 56): the step-by-step form. Your name
// and email fill in for you; pick family members for each spot.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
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

	return (
		<div className="flex flex-col gap-4">
			<Link
				href={back}
				className="text-muted-foreground text-sm hover:underline"
			>
				← {s.event.name}
			</Link>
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
			/>
		</div>
	);
}
