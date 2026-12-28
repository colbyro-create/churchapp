"use client";

// Submissions table (docs/07 § 135): first name, last name, email, sent at,
// then one column per question. "Columns" hides any you don't need (kept on
// this device); Download saves exactly what's shown as a spreadsheet.

import { Columns3, Download } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { Menu } from "@/components/menu";
import { Button } from "@/components/ui/button";
import { downloadSubmissionsAction } from "../actions";

export type TableRow = {
	id: string;
	createdAt: string;
	status: "new" | "reviewed";
	firstName: string;
	lastName: string;
	email: string;
	cells: Record<string, string>;
};

const when = new Intl.DateTimeFormat("en-US", {
	month: "short",
	day: "numeric",
	year: "numeric",
	hour: "numeric",
	minute: "2-digit",
	timeZone: "America/Chicago",
});

export function SubmissionsTable({
	formId,
	columns,
	rows,
	filters,
}: {
	formId: string;
	columns: { id: string; label: string }[];
	rows: TableRow[];
	filters: { q?: string; from?: string; to?: string };
}) {
	const key = `hc-form-cols-${formId}`;
	const [hidden, setHidden] = useState<string[]>([]);
	const [pending, start] = useTransition();
	const [msg, setMsg] = useState<string | null>(null);
	useEffect(() => {
		try {
			const v = JSON.parse(localStorage.getItem(key) ?? "[]");
			if (Array.isArray(v)) setHidden(v.filter((x) => typeof x === "string"));
		} catch {}
	}, [key]);
	function toggle(id: string) {
		const next = hidden.includes(id)
			? hidden.filter((x) => x !== id)
			: [...hidden, id];
		setHidden(next);
		try {
			localStorage.setItem(key, JSON.stringify(next));
		} catch {}
	}
	const shown = columns.filter((c) => !hidden.includes(c.id));

	function download() {
		setMsg(null);
		start(async () => {
			const res = await downloadSubmissionsAction(formId, filters);
			if (!res.ok) {
				setMsg(res.error.message);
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
		});
	}

	return (
		<div className="flex flex-col gap-3">
			<div className="flex flex-wrap items-center gap-2">
				<p className="mr-auto text-muted-foreground text-sm">
					{rows.length} {rows.length === 1 ? "submission" : "submissions"}
				</p>
				{columns.length > 0 ? (
					<Menu
						label={
							<>
								<Columns3 className="size-4" aria-hidden /> Columns
							</>
						}
						summaryClassName="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-card px-4 font-medium"
					>
						<div className="flex max-h-80 w-72 flex-col overflow-y-auto p-1">
							{columns.map((c) => (
								<label
									key={c.id}
									className="flex min-h-11 items-center gap-3 rounded-lg px-2 hover:bg-accent"
								>
									<input
										type="checkbox"
										checked={!hidden.includes(c.id)}
										onChange={() => toggle(c.id)}
										className="size-5 accent-hc-teal"
									/>
									<span className="truncate">{c.label}</span>
								</label>
							))}
						</div>
					</Menu>
				) : null}
				<Button
					type="button"
					variant="outline"
					onClick={download}
					disabled={pending || rows.length === 0}
				>
					<Download className="size-4" />
					{pending ? "Getting it ready…" : "Download"}
				</Button>
			</div>
			{msg ? (
				<p role="alert" className="text-destructive text-sm">
					{msg}
				</p>
			) : null}
			{rows.length === 0 ? (
				<p className="rounded-2xl border border-dashed p-8 text-center text-muted-foreground">
					No submissions here yet.
				</p>
			) : (
				<div className="overflow-x-auto rounded-2xl border border-border bg-card">
					<table className="w-full text-left text-sm">
						<thead className="border-border border-b text-muted-foreground">
							<tr>
								<th className="whitespace-nowrap px-4 py-3 font-medium">
									First name
								</th>
								<th className="whitespace-nowrap px-3 py-3 font-medium">
									Last name
								</th>
								<th className="px-3 py-3 font-medium">Email</th>
								<th className="whitespace-nowrap px-3 py-3 font-medium">
									Submitted at
								</th>
								{shown.map((c) => (
									<th
										key={c.id}
										className="min-w-40 max-w-64 px-3 py-3 font-medium"
									>
										<span className="line-clamp-2">{c.label}</span>
									</th>
								))}
							</tr>
						</thead>
						<tbody className="divide-y divide-border">
							{rows.map((r) => {
								const href = `/people/forms/${formId}/responses/${r.id}`;
								return (
									<tr key={r.id} className="align-top hover:bg-muted/40">
										<td className="whitespace-nowrap px-4 py-3">
											<Link
												href={href}
												className="font-semibold hover:underline"
											>
												{r.firstName || "—"}
											</Link>
											{r.status === "new" ? (
												<span className="ml-2 rounded-full bg-hc-coral px-2 py-0.5 font-medium text-white text-xs">
													New
												</span>
											) : null}
										</td>
										<td className="whitespace-nowrap px-3 py-3">
											<Link href={href} className="hover:underline">
												{r.lastName || "—"}
											</Link>
										</td>
										<td className="whitespace-nowrap px-3 py-3">
											{r.email || "—"}
										</td>
										<td className="whitespace-nowrap px-3 py-3">
											{when.format(new Date(r.createdAt))}
										</td>
										{shown.map((c) => (
											<td key={c.id} className="max-w-64 px-3 py-3">
												<span className="line-clamp-3">{r.cells[c.id]}</span>
											</td>
										))}
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}
