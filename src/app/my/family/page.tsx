// Congregation app — Family: you and your household. No directory: only
// your own household shows (docs/07 § 3.4). Grown-ups can edit their
// children and add a child.

import {
	Check,
	HeartHandshake,
	Mail,
	Pencil,
	Phone,
	UserPlus,
	UsersRound,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { NoRecordNotice } from "@/modules/congregation/components/no-record";
import { Notices } from "@/modules/congregation/components/notices";
import { getMyFamily } from "@/modules/congregation/queries";
import { listFamilyRequestsForMe } from "@/modules/households/family-find";
import { INVITE_ROLE_LABEL } from "@/modules/households/family-rules";
import {
	answerFamilyRequestFormAction,
	cancelFamilyInviteFormAction,
} from "@/modules/households/family-self-actions";
import {
	countMyWaitingFamilyRequests,
	listOpenFamilyInvites,
} from "@/modules/households/family-self-queries";
import { MedicalLine } from "@/modules/medical/components/medical-form";
import { getMedical, type MedicalNotes } from "@/modules/medical/queries";
import { PersonAvatar } from "@/modules/people/components/person-avatar";
import { displayName, initials } from "@/modules/people/display";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Family" };

const ROLE_LABEL: Record<string, string> = {
	head: "Head of household",
	spouse: "Spouse",
	adult: "Adult",
	child: "Child",
	other: "Other",
};

export default async function MyFamilyPage({
	searchParams,
}: {
	searchParams: Promise<{
		joined?: string;
		waiting?: string;
		asked?: string;
		msg?: string;
	}>;
}) {
	const sp = await searchParams;
	const user = await getCurrentUser();
	const family = await getMyFamily(user);

	if (!family) {
		return (
			<NoRecordNotice back="/my/family">
				Set up your profile, then you can add your family here.
			</NoRecordNotice>
		);
	}

	const [invites, waiting, forMe] = await Promise.all([
		family.household && family.canAddChild
			? listOpenFamilyInvites(family.household.id)
			: [],
		countMyWaitingFamilyRequests(user),
		listFamilyRequestsForMe(user),
	]);

	// Allergies + medical notes (docs/07 § 73): grown-ups see and edit their
	// household's.
	const medical = new Map(
		await Promise.all(
			family.members.map(
				async (m) => [m.id, await getMedical(user, m.id)] as const,
			),
		),
	);

	return (
		<main className="flex flex-col gap-5">
			<header className="flex flex-wrap items-end justify-between gap-3">
				<div>
					<h1 className="font-extrabold font-heading text-3xl tracking-tight">
						My family
					</h1>
					<p className="font-semibold">
						{family.household?.name ?? "Just you"}
					</p>
					<p className="text-muted-foreground text-sm">
						Only your household and church staff can see children&rsquo;s
						information.
					</p>
				</div>
				{family.canAddChild ? (
					<div className="flex flex-wrap gap-2">
						<Button asChild>
							<Link href="/my/family/add-spouse">
								<HeartHandshake className="size-5" aria-hidden="true" /> Add
								spouse
							</Link>
						</Button>
						<Button asChild variant="outline">
							<Link href="/my/family/add-child">
								<UserPlus className="size-5" aria-hidden="true" /> Add a child
							</Link>
						</Button>
						<Button asChild variant="outline">
							<Link href="/my/family/add-spouse?role=adult">
								<UsersRound className="size-5" aria-hidden="true" /> Another
								grown-up
							</Link>
						</Button>
					</div>
				) : null}
			</header>

			{sp.joined ? <Notices done="You're in! Welcome to the family." /> : null}
			{sp.asked ? (
				<Notices
					done={`Request sent! ${sp.asked.slice(0, 60)} will join your family once they tap Accept in their app.`}
				/>
			) : null}
			<Notices msg={sp.msg} />

			{forMe.map((r) => (
				<section
					key={r.id}
					className="hc-card flex flex-col gap-3 border-2 border-hc-teal p-5"
				>
					<p className="font-bold font-heading text-lg">
						{r.from} wants to add you to {r.householdName}
						{r.role === "spouse" ? " as their spouse" : ""}.
					</p>
					<p className="text-muted-foreground text-sm">
						If you accept, you&rsquo;ll move into their household and see each
						other&rsquo;s family info. Your children come with you only if no
						other grown-up is left in your current household.
					</p>
					<div className="flex flex-wrap gap-2">
						<form action={answerFamilyRequestFormAction}>
							<input type="hidden" name="inviteId" value={r.id} />
							<input type="hidden" name="answer" value="accept" />
							<Button type="submit">
								<Check className="size-5" aria-hidden="true" /> Accept
							</Button>
						</form>
						<form action={answerFamilyRequestFormAction}>
							<input type="hidden" name="inviteId" value={r.id} />
							<input type="hidden" name="answer" value="decline" />
							<Button type="submit" variant="outline">
								No thanks
							</Button>
						</form>
					</div>
				</section>
			))}
			{sp.waiting || waiting > 0 ? (
				<section className="hc-card border-2 border-hc-sun p-4">
					<p className="font-semibold">Waiting for the church office</p>
					<p className="text-muted-foreground text-sm">
						{waiting > 1
							? `${waiting} family changes are`
							: "Your family change is"}{" "}
						waiting for church staff to OK. It shows up here once they do.
					</p>
				</section>
			) : null}

			<ul className="grid gap-3 sm:grid-cols-2">
				{family.members.map((m) => (
					<li key={m.id} className="hc-card flex flex-col gap-3 p-4">
						<div className="flex items-center gap-3">
							<PersonAvatar
								url={m.photo}
								initials={initials(m)}
								className="size-12 text-sm"
							/>
							<div className="min-w-0 flex-1">
								<p className="truncate font-bold font-heading">
									{displayName(m)}
									{m.isMe ? (
										<span className="ml-2 rounded-md bg-hc-teal/15 px-2 py-0.5 align-middle font-semibold text-hc-teal-dark text-xs dark:text-hc-teal">
											You
										</span>
									) : null}
								</p>
								<p className="text-muted-foreground text-xs">
									{[
										m.role ? ROLE_LABEL[m.role] : null,
										m.age !== null ? `${m.age} yrs` : null,
									]
										.filter(Boolean)
										.join(" · ")}
								</p>
							</div>
							{m.editHref ? (
								<Button
									asChild
									variant="outline"
									size="sm"
									className="rounded-xl"
								>
									<Link href={m.editHref} aria-label={`Edit ${displayName(m)}`}>
										<Pencil className="size-3.5" aria-hidden="true" /> Edit
									</Link>
								</Button>
							) : null}
						</div>
						{medical.get(m.id) ? (
							<div className="flex flex-wrap items-center justify-between gap-2">
								<MedicalLine notes={medical.get(m.id) as MedicalNotes} />
								<Link
									href={`/my/family/${m.id}/medical`}
									className="text-hc-accent text-sm hover:underline"
								>
									Allergies &amp; medical
								</Link>
							</div>
						) : null}
						{!m.isChild && (m.email || m.phone) ? (
							<div className="flex flex-col gap-1 text-sm">
								{m.email ? (
									<a
										href={`mailto:${m.email}`}
										className="flex items-center gap-2 truncate hover:underline"
									>
										<Mail
											className="size-4 shrink-0 text-muted-foreground"
											aria-hidden="true"
										/>
										{m.email}
									</a>
								) : null}
								{m.phone ? (
									<a
										href={`tel:${m.phone}`}
										className="flex items-center gap-2 hover:underline"
									>
										<Phone
											className="size-4 shrink-0 text-muted-foreground"
											aria-hidden="true"
										/>
										{m.phone}
									</a>
								) : null}
							</div>
						) : null}
					</li>
				))}
			</ul>

			{invites.length > 0 ? (
				<section className="flex flex-col gap-2">
					<h2 className="font-bold font-heading text-lg">
						Waiting for an answer
					</h2>
					<ul className="flex flex-col gap-2">
						{invites.map((inv) => (
							<li
								key={inv.id}
								className="hc-card flex flex-wrap items-center justify-between gap-3 p-4"
							>
								<div>
									<p className="font-semibold">
										{inv.invitedLabel
											? `Waiting for ${inv.invitedLabel} to accept`
											: INVITE_ROLE_LABEL[inv.role]}
									</p>
									<p className="text-muted-foreground text-sm">
										Works until{" "}
										{inv.expiresAt.toLocaleDateString("en-US", {
											month: "short",
											day: "numeric",
											timeZone: "America/Chicago",
										})}
									</p>
								</div>
								<div className="flex flex-wrap gap-2">
									{inv.invitedLabel ? null : (
										<Button asChild variant="outline">
											<Link href={`/my/family/invite?id=${inv.id}`}>
												Show link
											</Link>
										</Button>
									)}
									<form action={cancelFamilyInviteFormAction}>
										<input type="hidden" name="inviteId" value={inv.id} />
										<Button type="submit" variant="ghost">
											Cancel
										</Button>
									</form>
								</div>
							</li>
						))}
					</ul>
				</section>
			) : null}

			<p className="text-muted-foreground text-sm">
				Spouse missing? Tap <b>Add spouse</b>. If they have an account, find
				them by name; if not, text them an invite link. Someone in the wrong
				household? Let the church office know and they&rsquo;ll fix it.
			</p>
		</main>
	);
}
