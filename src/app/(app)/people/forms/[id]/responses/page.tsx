import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { getForm, listResponses } from "@/modules/forms/queries";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";

const FILTERS = [
	{ value: "all", label: "All" },
	{ value: "new", label: "New" },
	{ value: "reviewed", label: "Reviewed" },
] as const;

export default async function FormResponsesPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ status?: string; msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "forms.submissions")) notFound();
	const { id } = await params;
	const sp = await searchParams;
	const status =
		sp.status === "new" || sp.status === "reviewed" ? sp.status : "all";
	const form = await getForm(user, id);
	if (!form) notFound();
	const rows = await listResponses(user, form.id, status);
	const when = new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
		timeZone: "America/Chicago",
	});

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href={
					can(user, "forms.manage")
						? `/people/forms/${form.id}`
						: "/people/forms"
				}
				className="text-muted-foreground text-sm hover:underline"
			>
				← {can(user, "forms.manage") ? form.title : "Forms"}
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">Responses</h1>
				<p className="text-muted-foreground text-sm">
					{form.title} · {form.total} in all, {form.fresh} new
				</p>
			</div>
			<Msg msg={sp.msg} />
			<Done msg={sp.done} />
			<nav aria-label="Show" className="flex gap-2">
				{FILTERS.map((f) => (
					<Link
						key={f.value}
						href={
							f.value === "all"
								? `/people/forms/${form.id}/responses`
								: `/people/forms/${form.id}/responses?status=${f.value}`
						}
						aria-current={status === f.value ? "page" : undefined}
						className="rounded-full border border-border px-3 py-1 text-sm aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
					>
						{f.label}
					</Link>
				))}
			</nav>
			{rows.length === 0 ? (
				<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
					Nothing here yet.
				</p>
			) : (
				<ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
					{rows.map((r) => (
						<li key={r.id}>
							<Link
								href={`/people/forms/${form.id}/responses/${r.id}`}
								className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50"
							>
								<div className="min-w-0 flex-1">
									<p className="truncate font-medium">{r.name}</p>
									<p className="truncate text-muted-foreground text-xs">
										{when.format(r.createdAt)}
										{r.preview ? ` · ${r.preview}` : ""}
									</p>
								</div>
								{r.status === "new" ? (
									<span className="shrink-0 rounded-full bg-primary px-2 py-0.5 font-medium text-primary-foreground text-xs">
										New
									</span>
								) : null}
							</Link>
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
