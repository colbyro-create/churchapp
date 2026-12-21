// "Set up your profile" (docs/07 § 118): signed in but no church record yet.
// Type your name, tick 18+, and you get a record linked to your account.

import { UserRound } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { Notices } from "@/modules/congregation/components/notices";
import { setUpMyProfileFormAction } from "@/modules/people/profile-setup-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Set up your profile" };

export default async function SetUpProfilePage({
	searchParams,
}: {
	searchParams: Promise<{ back?: string; msg?: string }>;
}) {
	const user = await getCurrentUser();
	const sp = await searchParams;
	const back = safeNextPath(sp.back, "/my/welcome");
	if (user.personId || !can(user, "people.create_self")) redirect(back);
	return (
		<main className="mx-auto flex w-full max-w-xl flex-col gap-5">
			<header className="flex flex-col gap-3">
				<span className="flex size-14 items-center justify-center rounded-2xl bg-hc-teal text-hc-deep">
					<UserRound className="size-7" aria-hidden="true" />
				</span>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Set up your profile
				</h1>
				<p className="text-lg">
					Tell us who you are so you can join groups, serve on a team, sign up
					for events and see your family.
				</p>
			</header>
			<Notices msg={sp.msg} />
			<form
				action={setUpMyProfileFormAction}
				className="hc-card flex flex-col gap-4 p-5"
			>
				<input type="hidden" name="back" value={back} />
				<div className="grid gap-4 sm:grid-cols-2">
					<label
						htmlFor="firstName"
						className="flex flex-col gap-1.5 font-semibold text-sm"
					>
						First name
						<Input
							id="firstName"
							name="firstName"
							required
							maxLength={80}
							autoComplete="given-name"
							defaultValue={user.firstName}
						/>
					</label>
					<label
						htmlFor="lastName"
						className="flex flex-col gap-1.5 font-semibold text-sm"
					>
						Last name
						<Input
							id="lastName"
							name="lastName"
							required
							maxLength={80}
							autoComplete="family-name"
							defaultValue={user.lastName}
						/>
					</label>
				</div>
				<label
					htmlFor="phone"
					className="flex flex-col gap-1.5 font-semibold text-sm"
				>
					Mobile phone{" "}
					<span className="font-normal text-muted-foreground">(optional)</span>
					<Input
						id="phone"
						name="phone"
						type="tel"
						maxLength={30}
						autoComplete="tel"
						inputMode="tel"
					/>
				</label>
				<p className="text-muted-foreground text-sm">
					Email: <b className="text-foreground">{user.email}</b>
				</p>
				<label className="flex min-h-12 items-start gap-3 text-base">
					<input
						type="checkbox"
						name="adult"
						required
						className="mt-1 size-5 shrink-0 accent-hc-teal"
					/>
					<span>
						I&rsquo;m 18 or older.{" "}
						<span className="text-muted-foreground text-sm">
							Younger? Ask a parent to add you from their family.
						</span>
					</span>
				</label>
				<Button type="submit" className="w-full sm:w-fit">
					Save my profile
				</Button>
			</form>
			<p className="text-muted-foreground text-sm">
				Already part of Heart City? If the church has you under a different
				email, the office can join the two later. Nothing is lost.
			</p>
		</main>
	);
}
