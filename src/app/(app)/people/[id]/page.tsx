import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { DeletePersonButton } from "@/modules/people/components/delete-person-button";
import { getPerson } from "@/modules/people/queries";

export const dynamic = "force-dynamic";

function formatBirthdate(date: Date | null): string {
	if (!date) return "—";
	return date.toISOString().slice(0, 10);
}

export default async function PersonDetailPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const person = await getPerson(user, id);
	if (!person) notFound();

	const canEdit = can(user, "people.update", {
		id: person.id,
		userId: person.userId,
	});
	const canDelete = can(user, "people.delete");
	// Members/volunteers have no directory — send them back home instead.
	const back = can(user, "people.read")
		? { href: "/people", label: "People" }
		: { href: "/", label: "Home" };

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-6">
			<div className="flex items-baseline gap-6">
				<Link
					href={back.href}
					className="text-muted-foreground text-sm hover:underline"
				>
					← {back.label}
				</Link>
				<h1 className="font-semibold text-2xl tracking-tight">
					{person.firstName} {person.lastName}
				</h1>
				<div className="ml-auto flex gap-2">
					{canEdit && (
						<Button asChild size="sm" variant="outline">
							<Link href={`/people/${person.id}/edit`}>Edit</Link>
						</Button>
					)}
					{canDelete && (
						<DeletePersonButton
							id={person.id}
							name={`${person.firstName} ${person.lastName}`}
						/>
					)}
				</div>
			</div>

			<dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 rounded-lg border bg-card p-4 text-sm shadow-sm">
				<dt className="text-muted-foreground">Email</dt>
				<dd>
					{person.email ?? <span className="text-muted-foreground">—</span>}
				</dd>

				<dt className="text-muted-foreground">Phone</dt>
				<dd>
					{person.phone ?? <span className="text-muted-foreground">—</span>}
				</dd>

				<dt className="text-muted-foreground">Campus</dt>
				<dd>{person.campus.name}</dd>

				<dt className="text-muted-foreground">Birthdate</dt>
				<dd>{formatBirthdate(person.birthdate)}</dd>

				<dt className="text-muted-foreground">Has login</dt>
				<dd>{person.userId ? "Yes" : "No"}</dd>
			</dl>

			{person.household && (
				<section className="flex flex-col gap-2">
					<h2 className="font-medium text-sm text-muted-foreground uppercase tracking-wide">
						Household · {person.household.name}
					</h2>
					<ul className="rounded-lg border bg-card p-4 text-sm shadow-sm">
						{person.household.members.map((m) => (
							<li key={m.id} className="py-1">
								{m.id === person.id ? (
									<span className="font-medium">
										{m.firstName} {m.lastName} (this page)
									</span>
								) : (
									<Link href={`/people/${m.id}`} className="hover:underline">
										{m.firstName} {m.lastName}
									</Link>
								)}
							</li>
						))}
					</ul>
				</section>
			)}
		</main>
	);
}
