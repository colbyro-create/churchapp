import { getCurrentUser } from "@/lib/auth/get-current-user";
import { listAuditEntries } from "@/modules/audit/queries";

export const dynamic = "force-dynamic";

function formatWhen(d: Date): string {
	// Compact "2026-04-20 18:44:12 UTC" — enough to spot-check without a tz
	// picker. Campus tz rendering would be nice polish later.
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} UTC`;
}

export default async function AdminAuditPage() {
	const viewer = await getCurrentUser();
	const entries = await listAuditEntries(viewer);

	return (
		<main className="flex flex-col gap-6">
			<div>
				<h2 className="font-medium text-lg">Audit log</h2>
				<p className="text-muted-foreground text-xs">
					Most recent {entries.length} sensitive actions. Entries are
					append-only — the application never rewrites or deletes rows here.
				</p>
			</div>

			{entries.length === 0 ? (
				<p className="rounded-md border border-dashed p-6 text-center text-muted-foreground text-sm">
					No audit entries yet.
				</p>
			) : (
				<div className="overflow-x-auto rounded-2xl border border-border bg-card px-4">
					<table className="w-full min-w-[36rem] border-collapse text-sm">
						<thead>
							<tr className="border-b text-left text-muted-foreground text-xs uppercase tracking-wide">
								<th className="py-2 pr-4 font-medium">When</th>
								<th className="py-2 pr-4 font-medium">Actor</th>
								<th className="py-2 pr-4 font-medium">Action</th>
								<th className="py-2 pr-4 font-medium">Entity</th>
								<th className="py-2 pr-4 font-medium">Metadata</th>
							</tr>
						</thead>
						<tbody>
							{entries.map((e) => (
								<tr key={e.id} className="border-b last:border-b-0 align-top">
									<td className="py-3 pr-4 font-mono text-muted-foreground text-xs tabular-nums">
										{formatWhen(e.createdAt)}
									</td>
									<td className="py-3 pr-4">
										<div>
											{e.actor.firstName} {e.actor.lastName}
										</div>
										<div className="font-mono text-muted-foreground text-xs">
											{e.actor.email}
										</div>
									</td>
									<td className="py-3 pr-4">
										<span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
											{e.action}
										</span>
									</td>
									<td className="py-3 pr-4 font-mono text-xs">
										<div>{e.entityType}</div>
										<div className="text-muted-foreground">{e.entityId}</div>
									</td>
									<td className="py-3 pr-4">
										{e.metadata ? (
											<details>
												<summary className="cursor-pointer text-muted-foreground text-xs">
													view
												</summary>
												<pre className="mt-2 overflow-x-auto rounded bg-muted p-2 text-[11px] leading-tight">
													{JSON.stringify(e.metadata, null, 2)}
												</pre>
											</details>
										) : (
											<span className="text-muted-foreground text-xs">—</span>
										)}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</main>
	);
}
