"use client";

import { Download, ShieldAlert } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { exportPeopleAction } from "@/modules/people-export/actions";

export function ExportForm({
	lists,
	hasCustomFields,
}: {
	lists: { id: string; name: string }[];
	hasCustomFields: boolean;
}) {
	const [listId, setListId] = useState("");
	const [includeChildren, setIncludeChildren] = useState(false);
	const [includeTags, setIncludeTags] = useState(true);
	const [includeCustomFields, setIncludeCustomFields] = useState(true);
	const [message, setMessage] = useState<string | null>(null);
	const [pending, start] = useTransition();

	function download() {
		setMessage(null);
		start(async () => {
			const res = await exportPeopleAction({
				listId: listId || undefined,
				includeChildren,
				includeTags,
				includeCustomFields,
			});
			if (!res.ok) {
				setMessage(res.error.message);
				return;
			}
			const blob = new Blob([res.data.csv], { type: "text/csv;charset=utf-8" });
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = res.data.filename;
			document.body.appendChild(a);
			a.click();
			a.remove();
			setTimeout(() => URL.revokeObjectURL(url), 10_000);
			setMessage(
				`Downloaded ${res.data.count} ${res.data.count === 1 ? "person" : "people"}.`,
			);
		});
	}

	return (
		<div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
			<div className="flex flex-col gap-1.5">
				<label htmlFor="export-scope" className="font-medium text-sm">
					Who
				</label>
				<select
					id="export-scope"
					value={listId}
					onChange={(e) => setListId(e.target.value)}
					className="h-11 w-full rounded-xl border border-input bg-transparent px-2.5 text-base"
				>
					<option value="">Everyone</option>
					{lists.map((l) => (
						<option key={l.id} value={l.id}>
							List: {l.name}
						</option>
					))}
				</select>
			</div>

			<label className="flex items-start gap-2 text-sm">
				<input
					type="checkbox"
					checked={includeTags}
					onChange={(e) => setIncludeTags(e.target.checked)}
					className="mt-0.5 size-4 accent-primary"
				/>
				Include tags
			</label>
			{hasCustomFields ? (
				<label className="flex items-start gap-2 text-sm">
					<input
						type="checkbox"
						checked={includeCustomFields}
						onChange={(e) => setIncludeCustomFields(e.target.checked)}
						className="mt-0.5 size-4 accent-primary"
					/>
					Include profile fields (T-shirt size, etc.)
				</label>
			) : null}

			<label className="flex items-start gap-2 rounded-xl border border-hc-coral/40 bg-hc-coral/10 p-3 text-sm">
				<input
					type="checkbox"
					checked={includeChildren}
					onChange={(e) => setIncludeChildren(e.target.checked)}
					className="mt-0.5 size-4 accent-primary"
				/>
				<span>
					<span className="flex items-center gap-1.5 font-medium">
						<ShieldAlert className="size-4 text-hc-coral" aria-hidden />
						Include children (18 and under)
					</span>
					<span className="block text-muted-foreground text-xs">
						Off by default to protect kids. If you turn it on, the export is
						flagged in the audit log.
					</span>
				</span>
			</label>

			<Button
				type="button"
				onClick={download}
				disabled={pending}
				className="self-start"
			>
				<Download className="size-4" aria-hidden />
				{pending ? "Preparing…" : "Download CSV"}
			</Button>
			{message ? (
				<p className="text-muted-foreground text-sm" role="status">
					{message}
				</p>
			) : null}
		</div>
	);
}
