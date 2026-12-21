// Congregation app — Family: you and your household. No directory: only
// your own household shows (docs/07 § 3.4). Grown-ups can edit their
// children and add a child.

import { Mail, Pencil, Phone, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { NoRecordNotice } from "@/modules/congregation/components/no-record";
import { getMyFamily } from "@/modules/congregation/queries";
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

export default async function MyFamilyPage() {
	const user = await getCurrentUser();
	const family = await getMyFamily(user);

	if (!family) {
		return (
			<NoRecordNotice back="/my/family">
				Set up your profile, then you can add your family here.
			</NoRecordNotice>
		);
	}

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
					<Button asChild className="rounded-xl">
						<Link href="/my/family/add-child">
							<UserPlus className="size-4" aria-hidden="true" /> Add a child
						</Link>
					</Button>
				) : null}
			</header>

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

			<p className="text-muted-foreground text-sm">
				Someone missing, or in the wrong household? Let the church office know
				and they&rsquo;ll fix it.
			</p>
		</main>
	);
}
