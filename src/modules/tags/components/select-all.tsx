"use client";

// Ticks / unticks every person checkbox that belongs to the bulk form.
export function SelectAll({ form }: { form: string }) {
	return (
		<label className="flex items-center gap-2 text-muted-foreground text-sm">
			<input
				type="checkbox"
				className="size-4 accent-primary"
				onChange={(e) => {
					for (const box of document.querySelectorAll<HTMLInputElement>(
						`input[type=checkbox][form="${form}"][name="personIds"]`,
					)) {
						box.checked = e.currentTarget.checked;
					}
				}}
			/>
			Select all
		</label>
	);
}
