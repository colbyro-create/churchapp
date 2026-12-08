import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { listCampuses } from "@/modules/campuses/queries";
import { createServiceFormAction } from "@/modules/service-planning/actions";

export const dynamic = "force-dynamic";

export default async function NewServicePage() {
	const user = await getCurrentUser();
	if (!can(user, "serviceplan.create")) {
		redirect("/services");
	}

	const campuses = (await listCampuses(user)).filter((c) => c.isActive);
	const defaultCampus = campuses.find((c) => c.isDefault) ?? campuses[0];

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-6">
			<div>
				<Link
					href="/services"
					className="text-muted-foreground text-sm hover:underline"
				>
					← Services
				</Link>
				<h1 className="mt-2 font-semibold text-2xl tracking-tight">
					New service
				</h1>
				<p className="text-muted-foreground text-xs">
					Creates an event + an attached service plan.
				</p>
			</div>

			<form
				action={createServiceFormAction}
				className="flex max-w-md flex-col gap-4"
			>
				<div className="flex flex-col gap-1">
					<label htmlFor="svc-name" className="font-medium text-sm">
						Service name
					</label>
					<Input
						id="svc-name"
						name="name"
						required
						autoFocus
						placeholder="Sunday AM"
					/>
				</div>

				{/* One location: the campus picker only appears if a second
				    campus is ever added (docs/07 — keep campus_id, hide pickers). */}
				{campuses.length <= 1 ? (
					<input
						type="hidden"
						name="campusId"
						value={defaultCampus?.id ?? ""}
					/>
				) : (
					<div className="flex flex-col gap-1">
						<label htmlFor="svc-campus" className="font-medium text-sm">
							Campus
						</label>
						<select
							id="svc-campus"
							name="campusId"
							required
							defaultValue={defaultCampus?.id ?? ""}
							className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
						>
							{campuses.map((c) => (
								<option key={c.id} value={c.id}>
									{c.name} ({c.timezone})
								</option>
							))}
						</select>
					</div>
				)}

				<div className="flex flex-col gap-1">
					<label htmlFor="svc-startsAt" className="font-medium text-sm">
						Start
					</label>
					<Input
						id="svc-startsAt"
						name="startsAt"
						type="datetime-local"
						required
					/>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="svc-endsAt" className="font-medium text-sm">
						End (optional)
					</label>
					<Input id="svc-endsAt" name="endsAt" type="datetime-local" />
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="svc-location" className="font-medium text-sm">
						Location (optional)
					</label>
					<Input id="svc-location" name="location" placeholder="Sanctuary" />
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="svc-notes" className="font-medium text-sm">
						Notes (optional)
					</label>
					<textarea
						id="svc-notes"
						name="notes"
						rows={4}
						className="rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
					/>
				</div>

				<div className="flex gap-2">
					<Button type="submit">Create service</Button>
					<Button type="button" variant="outline" asChild>
						<Link href="/services">Cancel</Link>
					</Button>
				</div>
			</form>
		</main>
	);
}
