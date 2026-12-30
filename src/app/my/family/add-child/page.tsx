import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { safeMyReturn } from "@/lib/congregation";
import { Notices } from "@/modules/congregation/components/notices";
import { getMyFamily } from "@/modules/congregation/queries";
import { addMyChildFormAction } from "@/modules/households/family-self-actions";
import { getHouseholdForFamily } from "@/modules/households/queries";
import { GENDER_LABEL } from "@/modules/people/display";
import { GENDER_CHOICES } from "@/modules/people/schema";

export const dynamic = "force-dynamic";

const inputClass = "h-10 rounded-xl";

export const metadata: Metadata = { title: "Add a child" };

// Congregation app — a household grown-up adds a child to their household.
export default async function MyAddChildPage({
	searchParams,
}: {
	searchParams: Promise<{ back?: string; msg?: string }>;
}) {
	// Came from a sign-up ("Add a child to my family"): go back there after.
	const sp = await searchParams;
	const back = safeMyReturn(sp.back) ?? "/my/family";
	const user = await getCurrentUser();
	const family = await getMyFamily(user);
	if (!family?.canAddChild) notFound();
	// No household yet: one is made for you when you save (docs/07 § 119).
	const household = family.household
		? await getHouseholdForFamily(user, family.household.id)
		: null;
	const myLast = family.members.find((m) => m.isMe)?.lastName ?? "";

	return (
		<main className="mx-auto flex w-full max-w-lg flex-col gap-5">
			<div>
				<BackLink href={back}>Back</BackLink>
				<h1 className="mt-2 font-bold text-2xl tracking-tight">Add a child</h1>
				<p className="text-muted-foreground text-sm">
					They&rsquo;ll be added to {household?.name ?? "your family"}. Only
					your household and church staff can see children&rsquo;s information.
				</p>
			</div>
			<Notices msg={sp.msg} />
			<form
				action={addMyChildFormAction}
				className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5"
			>
				<input type="hidden" name="householdId" value={household?.id ?? ""} />
				<input type="hidden" name="returnTo" value={back} />
				<div className="grid gap-4 sm:grid-cols-2">
					<div className="flex flex-col gap-1.5">
						<label htmlFor="c-first" className="font-medium text-sm">
							First name
						</label>
						<Input
							id="c-first"
							name="firstName"
							required
							autoFocus
							className={inputClass}
						/>
					</div>
					<div className="flex flex-col gap-1.5">
						<label htmlFor="c-last" className="font-medium text-sm">
							Last name
						</label>
						<Input
							id="c-last"
							name="lastName"
							required
							defaultValue={household?.lastName ?? myLast}
							className={inputClass}
						/>
					</div>
					<div className="flex flex-col gap-1.5">
						<label htmlFor="c-birth" className="font-medium text-sm">
							Birthday
						</label>
						<Input
							id="c-birth"
							name="birthdate"
							type="date"
							className={inputClass}
						/>
					</div>
					<div className="flex flex-col gap-1.5">
						<label htmlFor="c-gender" className="font-medium text-sm">
							Gender
						</label>
						<select
							id="c-gender"
							name="gender"
							defaultValue=""
							className="h-10 w-full rounded-xl border border-input bg-transparent px-3 text-sm"
						>
							<option value="">—</option>
							{GENDER_CHOICES.map((g) => (
								<option key={g} value={g}>
									{GENDER_LABEL[g]}
								</option>
							))}
						</select>
					</div>
				</div>
				<div className="flex gap-2">
					<Button
						type="submit"
						className="h-11 rounded-full px-6 font-semibold"
					>
						Add child
					</Button>
					<Button
						type="button"
						variant="ghost"
						asChild
						className="h-11 rounded-full"
					>
						<Link href={back}>Cancel</Link>
					</Button>
				</div>
			</form>
		</main>
	);
}
