// Submissions tab (docs/07 § 135): every response in one table with
// search, a date range, a column picker and Download.

import { Search } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { SubmissionsTable } from "@/modules/forms/components/submissions-table";
import { getForm, listSubmissionTable } from "@/modules/forms/queries";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";

const ymd = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");

export default async function FormResponsesPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{
		q?: string;
		from?: string;
		to?: string;
		msg?: string;
		done?: string;
	}>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "forms.submissions")) notFound();
	const { id } = await params;
	const sp = await searchParams;
	const filters = {
		q: (sp.q ?? "").trim().slice(0, 200),
		from: ymd(sp.from),
		to: ymd(sp.to),
	};
	const form = await getForm(user, id);
	if (!form) notFound();
	const table = await listSubmissionTable(user, form.id, filters);
	const filtered = Boolean(filters.q || filters.from || filters.to);

	return (
		<main className="flex w-full flex-col gap-4">
			<Msg msg={sp.msg} />
			<Done msg={sp.done} />
			<form
				action={`/people/forms/${form.id}/responses`}
				className="flex flex-wrap items-end gap-2"
			>
				<label htmlFor="sub-q" className="relative min-w-0 flex-1 basis-64">
					<span className="sr-only">Search submissions</span>
					<Search
						className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground"
						aria-hidden
					/>
					<Input
						id="sub-q"
						name="q"
						defaultValue={filters.q}
						placeholder="Search names, emails, answers"
						className="pl-11"
					/>
				</label>
				<label htmlFor="sub-from" className="grid gap-1 text-sm">
					<span className="text-muted-foreground">From</span>
					<Input
						id="sub-from"
						type="date"
						name="from"
						defaultValue={filters.from}
					/>
				</label>
				<label htmlFor="sub-to" className="grid gap-1 text-sm">
					<span className="text-muted-foreground">To</span>
					<Input id="sub-to" type="date" name="to" defaultValue={filters.to} />
				</label>
				<Button type="submit">Show</Button>
				{filtered ? (
					<Button asChild variant="ghost">
						<Link href={`/people/forms/${form.id}/responses`}>Clear</Link>
					</Button>
				) : null}
			</form>
			{filtered ? (
				<p className="text-muted-foreground text-sm">
					Showing matches out of {table.total} in all.
				</p>
			) : null}
			<SubmissionsTable
				formId={form.id}
				columns={table.columns}
				rows={table.rows.map((r) => ({
					id: r.id,
					createdAt: r.createdAt.toISOString(),
					status: r.status,
					firstName: r.firstName,
					lastName: r.lastName,
					email: r.email,
					cells: r.cells,
				}))}
				filters={filters}
			/>
		</main>
	);
}
