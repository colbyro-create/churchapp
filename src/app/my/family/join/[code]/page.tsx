// Join a family from an invite link (docs/07 § 119). The person has to be
// signed in (the app sends them to sign in and back here) and tap yes.

import { HeartHandshake } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { Notices } from "@/modules/congregation/components/notices";
import { getFamilyInvite } from "@/modules/households/family-self";
import { joinFamilyFormAction } from "@/modules/households/family-self-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Join a family" };

const STATE_TEXT = {
	used: "This invite has already been used. Ask them to send a new one.",
	expired: "This invite has run out. Ask them to send a new one.",
	cancelled: "This invite was cancelled.",
} as const;

export default async function JoinFamilyPage({
	params,
	searchParams,
}: {
	params: Promise<{ code: string }>;
	searchParams: Promise<{ msg?: string }>;
}) {
	const { code } = await params;
	const sp = await searchParams;
	const user = await getCurrentUser();
	const invite = await getFamilyInvite(code);

	if (!invite) {
		return (
			<main className="mx-auto flex w-full max-w-xl flex-col gap-4">
				<h1 className="font-extrabold font-heading text-3xl">
					Invite not found
				</h1>
				<p>Check the link, or ask them to send a new one.</p>
			</main>
		);
	}

	const already =
		user.personId !== null &&
		(await db.householdMember.count({
			where: { householdId: invite.householdId, personId: user.personId },
		})) > 0;
	const leavingWithKids = user.personId
		? await db.person.findUnique({
				where: { id: user.personId },
				select: { household: { select: { name: true, deletedAt: true } } },
			})
		: null;
	const oldHousehold =
		leavingWithKids?.household && !leavingWithKids.household.deletedAt
			? leavingWithKids.household.name
			: null;

	return (
		<main className="mx-auto flex w-full max-w-xl flex-col gap-5">
			<header className="flex flex-col gap-3">
				<span className="flex size-14 items-center justify-center rounded-2xl bg-hc-coral text-hc-deep">
					<HeartHandshake className="size-7" aria-hidden="true" />
				</span>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Join {invite.householdName}
				</h1>
				<p className="text-lg">
					{invite.invitedBy} invited you to join their family in the Heart City
					app.
				</p>
			</header>
			<Notices msg={sp.msg} />

			{invite.state !== "open" ? (
				<p className="hc-card p-5">{STATE_TEXT[invite.state]}</p>
			) : already ? (
				<section className="hc-card flex flex-col gap-3 p-5">
					<p>You&rsquo;re already in this family.</p>
					<Button asChild className="w-fit">
						<Link href="/my/family">See my family</Link>
					</Button>
				</section>
			) : user.personId ? (
				<form
					action={joinFamilyFormAction}
					className="hc-card flex flex-col gap-4 p-5"
				>
					<input type="hidden" name="code" value={code} />
					<p>
						You&rsquo;ll see each other&rsquo;s family, and can sign each
						other&rsquo;s children up for things.
						{oldHousehold && oldHousehold !== invite.householdName
							? ` You'll leave ${oldHousehold}. If no other grown-up is left there, your children come with you.`
							: ""}
					</p>
					<Button type="submit" className="w-full">
						Join this family
					</Button>
					<Button asChild variant="ghost" className="w-full">
						<Link href="/my">Not now</Link>
					</Button>
				</form>
			) : can(user, "people.create_self") ? (
				<form
					action={joinFamilyFormAction}
					className="hc-card flex flex-col gap-4 p-5"
				>
					<input type="hidden" name="code" value={code} />
					<p>First, tell us your name.</p>
					<div className="flex flex-col gap-1.5">
						<label htmlFor="j-first" className="font-semibold">
							First name
						</label>
						<Input
							id="j-first"
							name="firstName"
							required
							autoComplete="given-name"
							defaultValue={user.firstName}
						/>
					</div>
					<div className="flex flex-col gap-1.5">
						<label htmlFor="j-last" className="font-semibold">
							Last name
						</label>
						<Input
							id="j-last"
							name="lastName"
							required
							autoComplete="family-name"
							defaultValue={user.lastName}
						/>
					</div>
					<div className="flex flex-col gap-1.5">
						<label htmlFor="j-phone" className="font-semibold">
							Mobile phone{" "}
							<span className="font-normal text-muted-foreground">
								(optional)
							</span>
						</label>
						<Input id="j-phone" name="phone" type="tel" autoComplete="tel" />
					</div>
					<label htmlFor="j-adult" className="flex items-start gap-3">
						<input
							id="j-adult"
							type="checkbox"
							name="adult"
							required
							className="mt-1 size-5 accent-hc-teal-dark"
						/>
						<span>I&rsquo;m 18 or older.</span>
					</label>
					<Button type="submit" className="w-full">
						Join this family
					</Button>
				</form>
			) : null}
		</main>
	);
}
