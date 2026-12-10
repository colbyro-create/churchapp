// Group resources list (docs/07 § 41), shared by both apps. Files open
// through /api/group-resources/<id>, which checks access and hands out a
// short-lived link. Links open in a new tab.

import { ExternalLink, FileText, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { deleteResourceFormAction } from "../resource-actions";
import type { GroupResourceRow } from "../resource-queries";
import { formatBytes } from "../resources-rules";
import { EditResource } from "./resource-forms";

export function ResourceList({
	items,
	groupId,
	canLead,
}: {
	items: GroupResourceRow[];
	groupId: string;
	canLead: boolean;
}) {
	if (items.length === 0) {
		return (
			<p className="text-muted-foreground text-sm">
				{canLead
					? "Nothing yet. Add a study guide, a sign-up link or anything the group needs."
					: "Nothing has been shared yet."}
			</p>
		);
	}
	return (
		<ul className="flex flex-col">
			{items.map((r) => {
				const href =
					r.kind === "file" ? `/api/group-resources/${r.id}` : (r.url ?? "#");
				const Icon = r.kind === "file" ? FileText : ExternalLink;
				const meta = [
					r.kind === "file" && r.fileSize ? formatBytes(r.fileSize) : null,
					r.kind === "link" && r.url ? new URL(r.url).hostname : null,
					canLead ? `Added by ${r.addedBy}` : null,
				].filter(Boolean);
				return (
					<li
						key={r.id}
						className="flex flex-col gap-1 border-border border-b py-3 last:border-b-0"
					>
						<div className="flex items-start gap-3">
							<span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-hc-teal/15 text-hc-teal-dark dark:text-hc-teal">
								<Icon className="size-4" aria-hidden />
							</span>
							<span className="min-w-0 flex-1">
								<a
									href={href}
									{...(r.kind === "link"
										? { target: "_blank", rel: "noopener noreferrer" }
										: {})}
									className="font-semibold hover:underline"
								>
									{r.name}
								</a>
								{r.visibility === "leaders" ? (
									<span className="ml-2 inline-flex items-center gap-1 rounded-full bg-foreground/10 px-2 py-0.5 align-middle text-xs">
										<Lock className="size-3" aria-hidden /> Leaders only
									</span>
								) : null}
								{r.description ? (
									<span className="block whitespace-pre-wrap text-sm">
										{r.description}
									</span>
								) : null}
								{meta.length ? (
									<span className="block text-muted-foreground text-xs">
										{meta.join(" · ")}
									</span>
								) : null}
							</span>
						</div>
						{canLead ? (
							<details className="pl-12">
								<summary className="cursor-pointer text-muted-foreground text-sm">
									Edit
								</summary>
								<EditResource groupId={groupId} r={r} />
								<form action={deleteResourceFormAction} className="pt-3">
									<input type="hidden" name="resourceId" value={r.id} />
									<Button type="submit" size="sm" variant="destructive">
										Remove
									</Button>
								</form>
							</details>
						) : null}
					</li>
				);
			})}
		</ul>
	);
}
