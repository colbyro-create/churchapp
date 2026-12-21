// Invite a grown-up (docs/07 § 119): pick spouse / another grown-up, get a
// link + QR to text them. They open it, sign in and tap "Join this family".

import { HeartHandshake, Share2 } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { siteOrigin } from "@/lib/site-origin";
import { NoRecordNotice } from "@/modules/congregation/components/no-record";
import { Notices } from "@/modules/congregation/components/notices";
import { ShareButton } from "@/modules/congregation/components/share-button";
import { getMyFamily } from "@/modules/congregation/queries";
import {
	INVITE_ROLE_LABEL,
	inviteState,
} from "@/modules/households/family-rules";
import { createFamilyInviteFormAction } from "@/modules/households/family-self-actions";
import { ADULT_HOUSEHOLD_ROLES } from "@/modules/households/schema";
import { qrGrid } from "@/modules/invites/links";
import { membersOrigin, qrPath } from "@/modules/invites/rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Invite a grown-up" };

export default async function InviteGrownUpPage({
	searchParams,
}: {
	searchParams: Promise<{ id?: string; msg?: string; role?: string }>;
}) {
	const sp = await searchParams;
	const user = await getCurrentUser();
	const family = await getMyFamily(user);
	if (!family) {
		return (
			<NoRecordNotice back="/my/family/invite">
				Set up your profile, then you can invite your family.
			</NoRecordNotice>
		);
	}
	if (!family.canAddChild) notFound();

	let shown: {
		url: string;
		role: "spouse" | "adult";
		until: string;
		size: number;
		bits: string;
	} | null = null;
	if (sp.id && family.household) {
		const inv = await db.householdInvite.findFirst({
			where: { id: sp.id, householdId: family.household.id },
		});
		const adults = await db.householdMember.findMany({
			where: {
				householdId: family.household.id,
				role: { in: [...ADULT_HOUSEHOLD_ROLES] },
			},
			select: { personId: true },
		});
		if (
			inv &&
			inviteState(inv, new Date()) === "open" &&
			can(user, "household.family_edit", {
				householdId: family.household.id,
				adultPersonIds: adults.map((a) => a.personId),
			})
		) {
			const url = `${membersOrigin(await siteOrigin())}/my/family/join/${inv.code}`;
			shown = {
				url,
				role: inv.role === "spouse" ? "spouse" : "adult",
				until: inv.expiresAt.toLocaleDateString("en-US", {
					month: "long",
					day: "numeric",
					timeZone: "America/Chicago",
				}),
				...qrGrid(url),
			};
		}
	}

	return (
		<main className="mx-auto flex w-full max-w-xl flex-col gap-5">
			<div>
				<BackLink href="/my/family/add-spouse">Back</BackLink>
				<h1 className="mt-3 font-extrabold font-heading text-3xl tracking-tight">
					Invite a grown-up
				</h1>
				<p className="text-lg">
					Send your spouse or another grown-up in your home a link. When they
					open it and say yes, they join{" "}
					{family.household?.name ?? "your family"}.
				</p>
			</div>
			<Notices msg={sp.msg} />

			{shown ? (
				<section className="hc-card flex flex-col items-center gap-4 p-5 text-center">
					<p className="font-semibold">{INVITE_ROLE_LABEL[shown.role]}</p>
					<svg
						viewBox={`0 0 ${shown.size} ${shown.size}`}
						className="size-52 rounded-xl bg-white p-2"
						role="img"
						aria-label="QR code for the invite link"
						shapeRendering="crispEdges"
					>
						<path d={qrPath(shown.size, shown.bits)} fill="#000" />
					</svg>
					<p className="break-all text-muted-foreground text-sm">{shown.url}</p>
					<ShareButton
						text="Join our family in the Heart City Church app:"
						url={shown.url}
						title="Join our family"
						className="relative inline-flex h-12 items-center gap-2 rounded-full bg-hc-teal-dark px-6 font-semibold text-white dark:bg-hc-teal dark:text-hc-deep"
					>
						<Share2 className="size-5" aria-hidden="true" /> Text or share the
						link
					</ShareButton>
					<p className="text-muted-foreground text-sm">
						Works once, until {shown.until}. They can also scan the code with
						their phone camera.
					</p>
				</section>
			) : (
				<form
					action={createFamilyInviteFormAction}
					className="hc-card flex flex-col gap-4 p-5"
				>
					<fieldset className="flex flex-col gap-3">
						<legend className="mb-2 font-semibold">
							Who are you inviting?
						</legend>
						{(["spouse", "adult"] as const).map((r) => (
							<label
								key={r}
								className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border px-4 has-[:checked]:border-hc-teal has-[:checked]:bg-hc-teal/10"
							>
								<input
									type="radio"
									name="role"
									value={r}
									defaultChecked={
										r === (sp.role === "adult" ? "adult" : "spouse")
									}
									className="size-5 accent-hc-teal-dark"
								/>
								<span className="font-medium">{INVITE_ROLE_LABEL[r]}</span>
							</label>
						))}
					</fieldset>
					<Button type="submit" className="w-full">
						<HeartHandshake className="size-5" aria-hidden="true" /> Make the
						invite link
					</Button>
					<p className="text-muted-foreground text-sm">
						For grown-ups only. Add children with <b>Add a child</b>.
					</p>
				</form>
			)}
		</main>
	);
}
