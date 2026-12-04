import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { listCampuses } from "@/modules/campuses/queries";
import { createPersonFormAction } from "@/modules/people/actions";

export const dynamic = "force-dynamic";

export default async function NewPersonPage() {
	const user = await getCurrentUser();
	if (!can(user, "people.create")) {
		redirect("/people");
	}

	const campuses = (await listCampuses(user)).filter((c) => c.isActive);
	const defaultCampus = campuses.find((c) => c.isDefault) ?? campuses[0];

	return (
		<main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 p-8">
			<div>
				<Link
					href="/people"
					className="text-muted-foreground text-sm hover:underline"
				>
					← People
				</Link>
				<h1 className="mt-2 font-semibold text-2xl tracking-tight">
					New person
				</h1>
			</div>

			<form
				action={createPersonFormAction}
				className="flex max-w-md flex-col gap-4"
			>
				<div className="flex flex-col gap-1">
					<label htmlFor="person-firstName" className="font-medium text-sm">
						First name
					</label>
					<Input id="person-firstName" name="firstName" required autoFocus />
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="person-lastName" className="font-medium text-sm">
						Last name
					</label>
					<Input id="person-lastName" name="lastName" required />
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="person-email" className="font-medium text-sm">
						Email
					</label>
					<Input id="person-email" name="email" type="email" />
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="person-phone" className="font-medium text-sm">
						Phone
					</label>
					<Input id="person-phone" name="phone" type="tel" />
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="person-campus" className="font-medium text-sm">
						Campus
					</label>
					<select
						id="person-campus"
						name="campusId"
						required
						defaultValue={defaultCampus?.id ?? ""}
						className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
					>
						{campuses.map((c) => (
							<option key={c.id} value={c.id}>
								{c.name}
							</option>
						))}
					</select>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="person-birthdate" className="font-medium text-sm">
						Birthdate
					</label>
					<Input id="person-birthdate" name="birthdate" type="date" />
				</div>

				<div className="flex gap-2">
					<Button type="submit">Create</Button>
					<Button type="button" variant="outline" asChild>
						<Link href="/people">Cancel</Link>
					</Button>
				</div>
			</form>
		</main>
	);
}
