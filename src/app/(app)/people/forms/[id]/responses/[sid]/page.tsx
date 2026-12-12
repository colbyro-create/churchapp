import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	deleteSubmissionFormAction,
	setSubmissionStatusFormAction,
} from "@/modules/forms/actions";
import { getResponse } from "@/modules/forms/queries";
import { displayAnswer } from "@/modules/forms/rules";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";

export default async function FormResponsePage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string; sid: string }>;
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "forms.submissions")) notFound();
	const { id, sid } = await params;
	const { msg, done } = await searchParams;
	const r = await getResponse(user, sid);
	if (!r || r.formId !== id) notFound();
	const here = `/people/forms/${id}/responses/${sid}`;
	const when = new Intl.DateTimeFormat("en-US", {
		dateStyle: "medium",
		timeStyle: "short",
		timeZone: "America/Chicago",
	});

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href={`/people/forms/${id}/responses`}
				className="text-muted-foreground text-sm hover:underline"
			>
				← Responses
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">
					{r.person?.name ?? r.email ?? "Response"}
				</h1>
				<p className="text-muted-foreground text-sm">
					{r.formTitle} · {when.format(r.createdAt)}
					{r.signedIn ? " · signed in" : ""}
				</p>
			</div>
			<Msg msg={msg} />
			<Done msg={done} />

			<div className="flex flex-wrap gap-2">
				{r.person ? (
					<Button asChild size="sm" variant="outline">
						<Link href={`/people/${r.person.id}`}>Open profile</Link>
					</Button>
				) : null}
				<form action={setSubmissionStatusFormAction}>
					<input type="hidden" name="id" value={r.id} />
					<input
						type="hidden"
						name="status"
						value={r.status === "new" ? "reviewed" : "new"}
					/>
					<input type="hidden" name="back" value={here} />
					<Button type="submit" size="sm">
						{r.status === "new" ? "Mark reviewed" : "Mark as new"}
					</Button>
				</form>
			</div>
			{r.status === "reviewed" && r.reviewedAt ? (
				<p className="text-muted-foreground text-xs">
					Reviewed {when.format(r.reviewedAt)}
					{r.reviewedBy ? ` by ${r.reviewedBy}` : ""}
				</p>
			) : null}
			{!r.person ? (
				<p className="rounded-xl bg-muted p-3 text-muted-foreground text-sm">
					Not linked to a profile. That happens when someone under 18, or
					someone who didn&rsquo;t give their name and email, fills it in.
				</p>
			) : null}

			<dl className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
				{r.answers
					.filter((a) => a.type !== "heading")
					.map((a) => (
						<div key={a.fieldId} className="grid gap-0.5 px-4 py-3">
							<dt className="text-muted-foreground text-xs">{a.label}</dt>
							<dd className="whitespace-pre-wrap break-words text-sm">
								{displayAnswer(a) || "—"}
							</dd>
						</div>
					))}
			</dl>

			<form action={deleteSubmissionFormAction}>
				<input type="hidden" name="id" value={r.id} />
				<ConfirmSubmit
					message="Delete this response for good?"
					variant="outline"
					className="text-rose-600"
				>
					Delete response
				</ConfirmSubmit>
			</form>
		</main>
	);
}
