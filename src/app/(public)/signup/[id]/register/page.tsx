// Public Register (docs/07 §§ 55–56): "Log in" (your details fill in, add
// your family) or "Continue as guest" (?guest=1: the step-by-step form,
// typing your own details; guests register only themselves).

import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isSignedIn } from "@/lib/auth/signed-in";
import { GuestChoice } from "@/modules/guests/components/guest-choice";
import { RegisterFlow } from "@/modules/registrations/components/register-flow";
import { getGuestSignupPage } from "@/modules/registrations/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Register · Heart City Church" };

export default async function PublicRegisterPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ guest?: string }>;
}) {
	const { id } = await params;
	const { guest } = await searchParams;
	if (await isSignedIn()) redirect(`/my/signups/${id}/register`);
	const s = await getGuestSignupPage(id);
	if (!s) notFound();
	const back = `/signup/${s.id}`;
	if (!s.window.open) redirect(back);

	return (
		<main className="flex flex-col gap-4">
			<Link
				href={back}
				className="text-muted-foreground text-sm hover:underline"
			>
				← {s.event.name}
			</Link>
			{guest === "1" ? (
				<>
					<div className="flex flex-wrap items-baseline justify-between gap-2 rounded-2xl bg-muted/40 px-4 py-3">
						<p className="font-medium text-sm">{s.event.name}</p>
						<Link
							href={`/sign-in?next=${encodeURIComponent(`/my/signups/${s.id}/register`)}`}
							className="text-hc-accent text-sm hover:underline"
						>
							Have an account? Log in
						</Link>
					</div>
					<RegisterFlow
						kind="guest"
						registrationId={s.id}
						selections={s.selections}
						questions={s.questions}
						registrationQuestions={s.registrationQuestions}
						waitlistEnabled={s.waitlistEnabled}
						confirmationMessage={s.confirmationMessage}
						money={s.money}
						forms={s.forms}
						doneHref={back}
					/>
				</>
			) : (
				<>
					<h1 className="font-extrabold font-heading text-2xl">
						Register for {s.event.name}
					</h1>
					<GuestChoice
						loginNext={`/my/signups/${s.id}/register`}
						guestHref={`/signup/${s.id}/register?guest=1`}
						loginText="Your info fills in for you. Register your family too."
						guestText="No account? Just type your name and email."
					/>
				</>
			)}
		</main>
	);
}
