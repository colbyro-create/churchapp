// Delete my account (docs/07 § 140) — App Store rule 5.1.1(v).

import { TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { deleteMyAccountFormAction } from "@/modules/account/actions";
import { CONFIRM_WORD } from "@/modules/account/rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Delete my account" };

export default async function DeleteAccountPage({
	searchParams,
}: {
	searchParams: Promise<{ error?: string }>;
}) {
	const user = await getCurrentUser();
	const { error } = await searchParams;
	const allowed = can(user, "account.delete");

	return (
		<main className="mx-auto flex w-full max-w-xl flex-col gap-5">
			<header className="flex flex-col gap-3">
				<span className="flex size-14 items-center justify-center rounded-2xl bg-hc-coral text-white">
					<TriangleAlert className="size-7" aria-hidden="true" />
				</span>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Delete my account
				</h1>
				<p className="text-lg">
					This removes your sign-in for the Heart City app. It can't be undone.
				</p>
			</header>

			{error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 px-4 py-3 font-medium text-destructive text-sm"
				>
					{error}
				</p>
			) : null}

			{!allowed ? (
				<section className="hc-card flex flex-col gap-3 p-5">
					<p className="text-base">
						Your account has church staff access, so it can't be deleted here.
						Ask another admin to change your account to a member first, then
						come back to this page.
					</p>
					<Button asChild variant="outline" className="self-start">
						<Link href="/my/profile">Back to my profile</Link>
					</Button>
				</section>
			) : (
				<>
					<section className="hc-card flex flex-col gap-3 p-5">
						<h2 className="font-bold font-heading text-xl">What happens</h2>
						<ul className="flex list-disc flex-col gap-2 pl-5 text-base">
							<li>
								You're signed out and can't sign in with this account again.
							</li>
							<li>
								Your app notifications, private prayer requests, sermon progress
								and settings are deleted.
							</li>
							<li>
								Messages you posted in group chats stay, shown as "Former
								member".
							</li>
							<li>
								Your church profile (name, family, attendance) stays with the
								church office unless you tick the box below.
							</li>
							<li>
								Giving records are kept by Planning Center Giving for tax
								statements. Contact the office to change those.
							</li>
						</ul>
						<p className="text-muted-foreground text-sm">
							You can always make a new account later with the same email.
						</p>
					</section>

					<form
						action={deleteMyAccountFormAction}
						className="hc-card flex flex-col gap-4 p-5"
					>
						{user.personId ? (
							<label
								htmlFor="removeRecord"
								className="flex items-start gap-3 text-base"
							>
								<input
									id="removeRecord"
									name="removeRecord"
									type="checkbox"
									className="mt-1 size-5 shrink-0 accent-hc-coral"
								/>
								<span>
									Also remove my church profile. Your name and contact details
									will no longer show in the church's records.
								</span>
							</label>
						) : null}
						<label
							htmlFor="confirm"
							className="flex flex-col gap-1.5 font-semibold text-sm"
						>
							Type {CONFIRM_WORD} to confirm
							<Input
								id="confirm"
								name="confirm"
								required
								autoComplete="off"
								autoCapitalize="characters"
								maxLength={20}
							/>
						</label>
						<div className="flex flex-wrap gap-3">
							<Button type="submit" variant="destructive">
								Delete my account
							</Button>
							<Button asChild variant="outline">
								<Link href="/my/profile">Cancel</Link>
							</Button>
						</div>
					</form>
				</>
			)}
		</main>
	);
}
