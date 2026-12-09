import { DoorOpen, Projector, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { ResourceForm } from "@/modules/calendar/components/resource-form";
import { setResourceActiveFormAction } from "@/modules/calendar/rooms/actions";
import { listResources } from "@/modules/calendar/rooms/queries";

export const metadata: Metadata = { title: "Rooms & equipment" };
export const dynamic = "force-dynamic";

export default async function RoomsPage() {
	const user = await getCurrentUser();
	if (!can(user, "calendar.view")) notFound();
	const canManage = can(user, "calendar.manage");
	const items = await listResources(user, { includeArchived: canManage });

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href="/calendar"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Calendar
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">
					Rooms &amp; equipment
				</h1>
				<p className="text-muted-foreground text-sm">
					Book these on an event. If one is already taken at that time, you'll
					see who has it and can book anyway. Tap one to see its schedule.
				</p>
			</div>

			{canManage ? (
				<section className="rounded-3xl border border-border bg-card p-4">
					<h2 className="mb-3 font-semibold text-sm">Add a room or item</h2>
					<ResourceForm />
				</section>
			) : null}

			{items.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					No rooms yet.{canManage ? " Add your first one above." : ""}
				</p>
			) : (
				<ul className="flex flex-col gap-3">
					{items.map((r) => {
						const Icon = r.kind === "room" ? DoorOpen : Projector;
						return (
							<li
								key={r.id}
								className={`rounded-3xl border border-border bg-card p-4 ${r.isActive ? "" : "opacity-70"}`}
							>
								<Link
									href={`/calendar/rooms/${r.id}`}
									className="flex items-center gap-3 hover:underline"
								>
									<span
										className={`flex size-9 shrink-0 items-center justify-center rounded-full ${r.kind === "room" ? "bg-hc-teal" : "bg-hc-plum text-white"} text-hc-deep`}
									>
										<Icon className="size-4" aria-hidden="true" />
									</span>
									<span className="font-semibold">{r.name}</span>
									{r.capacity ? (
										<span className="flex items-center gap-1 text-muted-foreground text-xs">
											<Users className="size-3.5" aria-hidden="true" />
											{r.capacity}
										</span>
									) : null}
									{!r.isActive ? (
										<span className="text-muted-foreground text-xs">
											(archived)
										</span>
									) : null}
								</Link>
								{r.notes && !canManage ? (
									<p className="mt-1 text-muted-foreground text-sm">
										{r.notes}
									</p>
								) : null}
								{canManage ? (
									<details className="mt-2">
										<summary className="cursor-pointer text-muted-foreground text-sm">
											Edit
										</summary>
										<div className="mt-3 flex flex-col gap-3">
											<ResourceForm initial={r} />
											<form action={setResourceActiveFormAction}>
												<input type="hidden" name="id" value={r.id} />
												<input
													type="hidden"
													name="isActive"
													value={r.isActive ? "false" : "true"}
												/>
												<Button type="submit" size="sm" variant="outline">
													{r.isActive ? "Archive" : "Restore"}
												</Button>
											</form>
										</div>
									</details>
								) : null}
							</li>
						);
					})}
				</ul>
			)}
		</main>
	);
}
