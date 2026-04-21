import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { listCampuses } from "@/modules/campuses/queries";
import { updatePersonFormAction } from "@/modules/people/actions";
import { getPerson } from "@/modules/people/queries";

export const dynamic = "force-dynamic";

function formatBirthdateInput(date: Date | null): string {
	if (!date) return "";
	return date.toISOString().slice(0, 10);
}

export default async function EditPersonPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const person = await getPerson(user, id);
	if (!person) notFound();

	// Gate: only admin, planner, or a member editing their own Person.
	// Resource-scoped check — `isOwnPerson` evaluates user.id === person.userId.
	if (
		!can(user, "people.update", {
			id: person.id,
			userId: person.userId,
		})
	) {
		redirect(`/people/${person.id}`);
	}

	const campuses = (await listCampuses(user)).filter(
		(c) => c.isActive || c.id === person.campus.id,
	);

	return (
		<main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 p-8">
			<div>
				<Link
					href={`/people/${person.id}`}
					className="text-muted-foreground text-sm hover:underline"
				>
					← {person.firstName} {person.lastName}
				</Link>
				<h1 className="mt-2 font-semibold text-2xl tracking-tight">
					Edit person
				</h1>
			</div>

			<form
				action={updatePersonFormAction}
				className="flex max-w-md flex-col gap-4"
			>
				<input type="hidden" name="id" value={person.id} />

				<div className="flex flex-col gap-1">
					<label htmlFor="person-firstName" className="font-medium text-sm">
						First name
					</label>
					<Input
						id="person-firstName"
						name="firstName"
						defaultValue={person.firstName}
						required
					/>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="person-lastName" className="font-medium text-sm">
						Last name
					</label>
					<Input
						id="person-lastName"
						name="lastName"
						defaultValue={person.lastName}
						required
					/>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="person-email" className="font-medium text-sm">
						Email
					</label>
					<Input
						id="person-email"
						name="email"
						type="email"
						defaultValue={person.email ?? ""}
					/>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="person-phone" className="font-medium text-sm">
						Phone
					</label>
					<Input
						id="person-phone"
						name="phone"
						type="tel"
						defaultValue={person.phone ?? ""}
					/>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="person-campus" className="font-medium text-sm">
						Campus
					</label>
					<select
						id="person-campus"
						name="campusId"
						required
						defaultValue={person.campus.id}
						className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
					>
						{campuses.map((c) => (
							<option key={c.id} value={c.id}>
								{c.name}
								{!c.isActive ? " (inactive)" : ""}
							</option>
						))}
					</select>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="person-birthdate" className="font-medium text-sm">
						Birthdate
					</label>
					<Input
						id="person-birthdate"
						name="birthdate"
						type="date"
						defaultValue={formatBirthdateInput(person.birthdate)}
					/>
				</div>

				<div className="flex gap-2">
					<Button type="submit">Save</Button>
					<Button type="button" variant="outline" asChild>
						<Link href={`/people/${person.id}`}>Cancel</Link>
					</Button>
				</div>
			</form>
		</main>
	);
}
