// Private notes section of a profile. Server component.
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	addPersonNoteFormAction,
	deletePersonNoteFormAction,
} from "@/modules/notes/actions";
import type { PersonNotesView } from "@/modules/notes/queries";
import { NOTE_VISIBILITY_LABEL } from "@/modules/notes/schema";

function when(d: Date): string {
	return d.toLocaleString("en-US", {
		timeZone: "America/Chicago",
		month: "short",
		day: "numeric",
		year: "numeric",
		hour: "numeric",
		minute: "2-digit",
	});
}

export function NotesCard({
	personId,
	view,
}: {
	personId: string;
	view: PersonNotesView;
}) {
	return (
		<section
			id="notes"
			className="scroll-mt-24 rounded-2xl border border-border bg-card p-4 sm:p-5"
		>
			<div className="mb-1 flex items-center gap-2">
				<Lock className="size-4 text-muted-foreground" aria-hidden />
				<h2 className="font-semibold text-muted-foreground text-xs uppercase tracking-wide">
					Private notes
				</h2>
			</div>
			<p className="mb-4 text-muted-foreground text-xs">
				Never shown to this person or their family. Each time this section is
				opened, it&rsquo;s recorded in the audit log.
			</p>

			<form action={addPersonNoteFormAction} className="flex flex-col gap-2">
				<input type="hidden" name="personId" value={personId} />
				<label htmlFor="note-body" className="sr-only">
					New note
				</label>
				<textarea
					id="note-body"
					name="body"
					required
					maxLength={5000}
					rows={3}
					placeholder="Add a note…"
					className="w-full rounded-xl border border-input bg-transparent px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
				/>
				<div className="flex items-center gap-2">
					{view.levels.length > 1 ? (
						<select
							name="visibility"
							defaultValue="staff"
							aria-label="Who can see this note"
							className="h-11 rounded-xl border border-input bg-transparent px-2.5 text-base"
						>
							{view.levels.map((v) => (
								<option key={v} value={v}>
									{NOTE_VISIBILITY_LABEL[v]}
								</option>
							))}
						</select>
					) : (
						<>
							<input type="hidden" name="visibility" value={view.levels[0]} />
							<span className="text-muted-foreground text-xs">
								{NOTE_VISIBILITY_LABEL[view.levels[0] ?? "staff"]}
							</span>
						</>
					)}
					<Button type="submit" size="sm" className="ml-auto rounded-full">
						Save note
					</Button>
				</div>
			</form>

			{view.notes.length === 0 ? (
				<p className="mt-4 text-muted-foreground text-sm">No notes yet.</p>
			) : (
				<ul className="mt-4 divide-y divide-border">
					{view.notes.map((n) => (
						<li key={n.id} className="py-3">
							<p className="whitespace-pre-wrap text-sm">{n.body}</p>
							<div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground text-xs">
								<span>
									{n.author.firstName} {n.author.lastName} · {when(n.createdAt)}
								</span>
								<span className="rounded-full bg-muted px-2 py-0.5">
									{NOTE_VISIBILITY_LABEL[n.visibility]}
								</span>
								{n.canDelete ? (
									<form action={deletePersonNoteFormAction} className="ml-auto">
										<input type="hidden" name="noteId" value={n.id} />
										<button
											type="submit"
											className="text-destructive hover:underline"
										>
											Remove
										</button>
									</form>
								) : null}
							</div>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
