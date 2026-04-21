import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { updateCampusFormAction } from "@/modules/campuses/actions";
import { getCampus } from "@/modules/campuses/queries";

export const dynamic = "force-dynamic";

export default async function EditCampusPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const campus = await getCampus(user, id);
	if (!campus) notFound();

	return (
		<main className="flex flex-col gap-6">
			<div>
				<Link
					href="/admin/campuses"
					className="text-muted-foreground text-sm hover:underline"
				>
					← All campuses
				</Link>
				<h2 className="mt-2 font-medium text-lg">Edit {campus.name}</h2>
			</div>

			<form
				action={updateCampusFormAction}
				className="flex max-w-md flex-col gap-4"
			>
				<input type="hidden" name="id" value={campus.id} />

				<div className="flex flex-col gap-1">
					<label htmlFor="campus-name" className="font-medium text-sm">
						Name
					</label>
					<Input
						id="campus-name"
						name="name"
						defaultValue={campus.name}
						required
					/>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="campus-slug" className="font-medium text-sm">
						Slug
					</label>
					<Input
						id="campus-slug"
						name="slug"
						defaultValue={campus.slug}
						required
						pattern="^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$"
					/>
					<span className="text-muted-foreground text-xs">
						Lowercase letters, digits, and hyphens.
					</span>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="campus-timezone" className="font-medium text-sm">
						Timezone
					</label>
					<Input
						id="campus-timezone"
						name="timezone"
						defaultValue={campus.timezone}
						required
					/>
					<span className="text-muted-foreground text-xs">
						IANA timezone (e.g., <code>America/Chicago</code>).
					</span>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="campus-address" className="font-medium text-sm">
						Address
					</label>
					<Input
						id="campus-address"
						name="address"
						defaultValue={campus.address ?? ""}
					/>
				</div>

				<div className="flex gap-2">
					<Button type="submit">Save</Button>
					<Button type="button" variant="outline" asChild>
						<Link href="/admin/campuses">Cancel</Link>
					</Button>
				</div>
			</form>
		</main>
	);
}
