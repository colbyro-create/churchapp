import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { addChildFormAction } from "@/modules/households/family-actions";
import { getHouseholdForFamily } from "@/modules/households/queries";
import { GENDER_LABEL } from "@/modules/people/display";
import { GENDER_CHOICES } from "@/modules/people/schema";

export const dynamic = "force-dynamic";

const inputClass = "h-10 rounded-xl";

export default async function AddChildPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const household = await getHouseholdForFamily(user, id);
	if (!household) notFound();
	const back = user.personId ? `/people/${user.personId}` : "/";

	return (
		<main className="mx-auto flex w-full max-w-lg flex-col gap-5">
			<PageHeader
				back={{ href: back, label: "My profile" }}
				title="Add a child"
				description={
					<>
						They&rsquo;ll be added to {household.name}. Only your household and
						church staff can see children&rsquo;s information.
					</>
				}
			/>
			<form
				action={addChildFormAction}
				className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5"
			>
				<input type="hidden" name="householdId" value={household.id} />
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
							defaultValue={household.lastName ?? ""}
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
