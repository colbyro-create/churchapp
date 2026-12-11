import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { updatePlanItemFormAction } from "@/modules/service-planning/items/actions";
import { formatLength } from "@/modules/service-planning/plan-rules";
import { getServicePlan } from "@/modules/service-planning/queries";

export const dynamic = "force-dynamic";

const ITEM_TYPES = [
	{ value: "segment", label: "Item" },
	{ value: "song", label: "Song" },
	{ value: "header", label: "Header" },
	{ value: "media", label: "Media" },
	{ value: "scripture", label: "Scripture" },
	{ value: "note", label: "Note" },
	{ value: "announcement", label: "Announcement" },
] as const;

export default async function EditPlanItemPage({
	params,
}: {
	params: Promise<{ id: string; itemId: string }>;
}) {
	const { id: planId, itemId } = await params;
	const user = await getCurrentUser();
	if (!can(user, "serviceplan.update")) {
		redirect(`/services/${planId}`);
	}

	// Use getServicePlan for the read + resource-scoped check, then pull the
	// single item from its items array. Avoids a second query and keeps the
	// authorization pathway consistent with the detail page.
	const plan = await getServicePlan(user, planId);
	if (!plan) notFound();

	const item = plan.items.find((i) => i.id === itemId);
	if (!item) notFound();

	// Server action wrapper takes planId + id via FormData. We include planId
	// explicitly so the action can revalidate the right path.
	async function submitAction(formData: FormData): Promise<void> {
		"use server";
		await updatePlanItemFormAction(formData);
		const nextPlanId = formData.get("planId");
		redirect(
			typeof nextPlanId === "string" ? `/services/${nextPlanId}` : "/services",
		);
	}

	// For song-referencing items, show the title the schema will show without
	// requiring a song-picker UI (which lands later when Songs have a module).
	// Admins who want to clear the ref can just delete the value.
	const song = item.refSongId
		? await db.song.findFirst({
				where: { id: item.refSongId, deletedAt: null },
				select: { id: true, title: true },
			})
		: null;

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-6">
			<div>
				<Link
					href={`/services/${planId}`}
					className="text-muted-foreground text-sm hover:underline"
				>
					← {plan.title}
				</Link>
				<h1 className="mt-2 font-semibold text-2xl tracking-tight">
					Edit item
				</h1>
				<p className="text-muted-foreground text-xs">
					Position #{item.orderIndex} · use ↑ / ↓ on the plan page to reorder.
				</p>
			</div>

			<form action={submitAction} className="flex max-w-md flex-col gap-4">
				<input type="hidden" name="id" value={item.id} />
				<input type="hidden" name="planId" value={planId} />

				<div className="flex flex-col gap-1">
					<label htmlFor="item-type" className="font-medium text-sm">
						Type
					</label>
					<select
						id="item-type"
						name="itemType"
						required
						defaultValue={item.itemType}
						className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
					>
						{ITEM_TYPES.map((t) => (
							<option key={t.value} value={t.value}>
								{t.label}
							</option>
						))}
					</select>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="item-title" className="font-medium text-sm">
						Title
					</label>
					<Input
						id="item-title"
						name="title"
						defaultValue={item.title}
						required
					/>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="item-duration" className="font-medium text-sm">
						Length (minutes:seconds)
					</label>
					<Input
						id="item-duration"
						name="length"
						placeholder="5:00"
						defaultValue={formatLength(item.durationSeconds)}
					/>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="item-scripture" className="font-medium text-sm">
						Scripture reference
					</label>
					<Input
						id="item-scripture"
						name="refScripture"
						defaultValue={item.refScripture ?? ""}
						placeholder="e.g. John 1:1-14"
					/>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="item-notes" className="font-medium text-sm">
						Notes
					</label>
					<textarea
						id="item-notes"
						name="notes"
						rows={3}
						defaultValue={item.notes ?? ""}
						className="rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
					/>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="item-song-id" className="font-medium text-sm">
						Linked song (optional)
					</label>
					<Input
						id="item-song-id"
						name="refSongId"
						defaultValue={item.refSongId ?? ""}
						placeholder="Song id (song-picker UI lands with the Songs module)"
					/>
					{song ? (
						<p className="text-muted-foreground text-xs">
							Currently linked: <strong>{song.title}</strong>
						</p>
					) : null}
				</div>

				<div className="flex gap-2">
					<Button type="submit">Save</Button>
					<Button type="button" variant="outline" asChild>
						<Link href={`/services/${planId}`}>Cancel</Link>
					</Button>
				</div>
			</form>
		</main>
	);
}
