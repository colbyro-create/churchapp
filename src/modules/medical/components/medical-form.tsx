// Allergies + medical notes form (docs/07 § 73). Used on the leader profile
// and in the members app for parents.
import { Button } from "@/components/ui/button";
import { saveMedicalFormAction } from "@/modules/medical/actions";
import type { MedicalNotes } from "@/modules/medical/queries";

const box =
	"w-full rounded-xl border bg-background px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function MedicalForm({
	personId,
	notes,
	returnTo,
	firstName,
}: {
	personId: string;
	notes: MedicalNotes;
	returnTo: string;
	firstName: string;
}) {
	return (
		<form action={saveMedicalFormAction} className="flex flex-col gap-3">
			<input type="hidden" name="personId" value={personId} />
			<input type="hidden" name="returnTo" value={returnTo} />
			<label className="flex flex-col gap-1 text-sm">
				<span className="font-semibold">Allergies</span>
				<input
					name="allergies"
					defaultValue={notes.allergies ?? ""}
					maxLength={300}
					placeholder="e.g. Peanuts, tree nuts, dairy"
					className={box}
				/>
			</label>
			<label className="flex flex-col gap-1 text-sm">
				<span className="font-semibold">Other medical notes</span>
				<textarea
					name="medicalNotes"
					defaultValue={notes.medicalNotes ?? ""}
					maxLength={600}
					rows={3}
					placeholder={`Anything the kids team should know about ${firstName} — e.g. has an inhaler, EpiPen in diaper bag`}
					className={box}
				/>
			</label>
			<p className="text-muted-foreground text-xs">
				Only church staff, {firstName}&rsquo;s family, and the volunteer
				checking {firstName} in can see this. It prints on {firstName}
				&rsquo;s name tag.
			</p>
			<Button type="submit" className="w-fit rounded-xl">
				Save
			</Button>
		</form>
	);
}

/** Short read-only line, e.g. on a family card. */
export function MedicalLine({ notes }: { notes: MedicalNotes }) {
	const text = [notes.allergies, notes.medicalNotes]
		.filter(Boolean)
		.join(" · ");
	return text ? (
		<p className="w-fit rounded-lg bg-amber-100 px-2 py-0.5 font-semibold text-amber-900 text-sm dark:bg-amber-400/20 dark:text-amber-200">
			⚠ {text}
		</p>
	) : (
		<p className="text-muted-foreground text-sm">No allergies on file</p>
	);
}
