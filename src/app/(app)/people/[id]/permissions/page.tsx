// A person's leader-app permissions, one level per area (docs/07 § 137).
// Admin only. Staff and admins have every area automatically; everyone else
// has none until given here.

import { ShieldCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { siteOrigin } from "@/lib/site-origin";
import {
	type AccessRole,
	AREA_LABEL,
	AREAS,
	type AreaChoice,
	areaChoices,
	choiceHelp,
	choiceLabel,
	hasFullAccess,
	ROLE_HELP,
	ROLE_LABEL,
} from "@/modules/identity/access-rules";
import {
	CopyMessage,
	inviteMessage,
} from "@/modules/identity/components/invite-form";
import { setPersonAccessFormAction } from "@/modules/identity/person-access-actions";
import { getPersonAccess } from "@/modules/identity/person-access-queries";

export const dynamic = "force-dynamic";

const ROLES: AccessRole[] = ["member", "leader", "volunteer", "staff", "admin"];

function asAccessRole(role: string): AccessRole {
	if (role === "planner") return "leader";
	return (ROLES as string[]).includes(role) ? (role as AccessRole) : "member";
}

export default async function PersonPermissionsPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const { id } = await params;
	const { msg, done } = await searchParams;
	const user = await getCurrentUser();
	if (!can(user, "user.role_change")) notFound();
	const info = await getPersonAccess(user, id);
	if (!info) notFound();
	const origin = await siteOrigin();

	const current = info.account ?? info.pending;
	const role = asAccessRole(current?.role ?? "member");
	const grants = current?.grants ?? {};
	const blocked =
		info.isChild || (!info.account && (!info.email || info.emailTaken));
	const lockRole = info.account?.isYou === true;

	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: `/people/${info.personId}`, label: info.name }}
				title={`Permissions for ${info.name}`}
				description="Choose what they can do in each area of the leader app. Staff and admins have full access to every area. Everyone else has none until you give it."
			/>

			{done ? (
				<p
					role="status"
					className="rounded-2xl bg-hc-teal/15 p-4 font-medium text-hc-teal-dark dark:text-hc-teal"
				>
					{done}
				</p>
			) : null}
			{msg ? (
				<p
					role="alert"
					className="rounded-2xl bg-hc-coral/15 p-4 font-medium text-hc-coral"
				>
					{msg}
				</p>
			) : null}

			{info.isChild ? (
				<Banner>
					{info.name} is 18 or under, so they can&rsquo;t have leader app
					permissions.
				</Banner>
			) : !info.account && !info.email ? (
				<Banner
					action={
						<Button asChild variant="outline">
							<Link href={`/people/${info.personId}/edit`}>Add an email</Link>
						</Button>
					}
				>
					{info.name} needs an email address before they can have permissions.
				</Banner>
			) : info.emailTaken ? (
				<Banner
					action={
						<Button asChild variant="outline">
							<Link href="/people/duplicates">Find duplicates</Link>
						</Button>
					}
				>
					Someone already has an account with {info.email}, but it isn&rsquo;t
					tied to this profile. Merge the duplicate profiles first, or change
					their access in Settings → Users &amp; roles.
				</Banner>
			) : (
				<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5">
					<p className="flex items-center gap-2 font-semibold">
						<ShieldCheck className="size-5 text-hc-teal" aria-hidden="true" />
						{info.account
							? `Has an account · ${ROLE_LABEL[role]}`
							: info.pending
								? `Waiting for their first sign-in · ${ROLE_LABEL[role]}`
								: "No account yet"}
					</p>
					<p className="text-muted-foreground text-sm">
						{info.account
							? info.account.isYou
								? "This is you. You can change your areas, but not your own role — ask another admin."
								: "Changes take effect the next time they open a page."
							: `When you save, these permissions start the first time they sign in with ${info.email}.`}
					</p>
					{info.pending && info.email ? (
						<CopyMessage
							heading="Send them this message so they can sign in:"
							text={inviteMessage(origin, info.email)}
						/>
					) : null}
				</section>
			)}

			{blocked ? null : (
				<form
					action={setPersonAccessFormAction}
					className="group/perm flex flex-col gap-5"
				>
					<input type="hidden" name="personId" value={info.personId} />

					<fieldset className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5">
						<legend className="float-left mb-1 font-heading font-semibold text-xl">
							Account type
						</legend>
						<div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
							{ROLES.map((r) => (
								<label key={r} className="cursor-pointer">
									<input
										type="radio"
										name="role"
										value={r}
										defaultChecked={r === role}
										disabled={lockRole && r !== role}
										data-full={hasFullAccess(r) ? "" : undefined}
										className="peer sr-only"
									/>
									<span className="flex h-full flex-col gap-1 rounded-2xl border-2 border-border p-3 peer-checked:border-hc-teal peer-checked:bg-hc-teal/10 peer-focus-visible:ring-2 peer-focus-visible:ring-hc-teal peer-disabled:opacity-50">
										<span className="font-semibold">{ROLE_LABEL[r]}</span>
										<span className="text-muted-foreground text-sm">
											{ROLE_HELP[r]}
										</span>
									</span>
								</label>
							))}
						</div>
						<p className="text-muted-foreground text-sm">
							A member you give any area to becomes a leader.
						</p>
					</fieldset>

					<p className="hidden rounded-2xl bg-hc-teal/10 p-4 font-medium group-has-[[data-full]:checked]/perm:block">
						Staff and admins have full access to every area, so there&rsquo;s
						nothing to pick below.
					</p>

					<section className="grid gap-4 md:grid-cols-2 group-has-[[data-full]:checked]/perm:hidden">
						{AREAS.map((a) => {
							const have: AreaChoice = grants[a] ?? "none";
							return (
								<fieldset
									key={a}
									className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-5"
								>
									<legend className="float-left mb-1 font-heading font-semibold text-xl">
										{AREA_LABEL[a]}
									</legend>
									{areaChoices(a).map((c) => (
										<label key={c} className="cursor-pointer">
											<input
												type="radio"
												name={`area_${a}`}
												value={c}
												defaultChecked={c === have}
												className="peer sr-only"
											/>
											<span className="flex min-h-11 flex-col justify-center rounded-2xl border-2 border-border px-3 py-2 peer-checked:border-hc-teal peer-checked:bg-hc-teal/10 peer-focus-visible:ring-2 peer-focus-visible:ring-hc-teal">
												<span className="font-semibold">
													{choiceLabel(a, c)}
												</span>
												<span className="text-muted-foreground text-sm">
													{choiceHelp(a, c)}
												</span>
											</span>
										</label>
									))}
									{a === "services" ? (
										<p className="text-muted-foreground text-sm">
											Serve team leaders also get their own team automatically.
											{info.account ? (
												<>
													{" "}
													<Link
														href={`/admin/users/${info.account.userId}/services`}
														className="font-medium text-hc-accent underline"
													>
														More Services options
													</Link>
												</>
											) : null}
										</p>
									) : null}
								</fieldset>
							);
						})}
					</section>

					<div className="sticky bottom-4 z-10 flex justify-end">
						<Button type="submit" size="lg" className="shadow-lg">
							Save permissions
						</Button>
					</div>
				</form>
			)}
		</main>
	);
}

function Banner({
	children,
	action,
}: {
	children: React.ReactNode;
	action?: React.ReactNode;
}) {
	return (
		<div className="flex flex-wrap items-center gap-3 rounded-3xl bg-hc-coral/15 p-5">
			<TriangleAlert
				className="size-6 shrink-0 text-hc-coral"
				aria-hidden="true"
			/>
			<p className="min-w-0 flex-1 basis-60 font-medium">{children}</p>
			{action}
		</div>
	);
}
