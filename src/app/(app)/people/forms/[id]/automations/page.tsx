// Automations tab (docs/07 § 135): what happens after someone sends the
// form — a tag, a workflow for everyone, and the workflow questions.

import { Tag, Workflow } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { saveFormSettingsFormAction } from "@/modules/forms/actions";
import { getForm, tagChoices } from "@/modules/forms/queries";
import { readWorkflowMap } from "@/modules/forms/rules";
import {
	Done,
	fieldCls,
	Msg,
} from "@/modules/service-planning/components/plan-ui";
import { workflowChoices } from "@/modules/workflows/queries";

export const dynamic = "force-dynamic";

export default async function FormAutomationsPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "forms.manage")) notFound();
	const { id } = await params;
	const { msg, done } = await searchParams;
	const [form, tags, workflows] = await Promise.all([
		getForm(user, id),
		tagChoices(user),
		workflowChoices(user),
	]);
	if (!form) notFound();
	const here = `/people/forms/${form.id}/automations`;
	const wfName = (wid: string) =>
		workflows.find((w) => w.id === wid)?.name ?? "A workflow (no steps yet)";
	const questions = form.fields
		.map((f) => ({ f, map: readWorkflowMap(f.workflowMap) }))
		.filter((x) => x.map !== null);

	return (
		<main className="grid w-full items-start gap-5 lg:grid-cols-2">
			<div className="flex flex-col gap-5 lg:col-span-2">
				<Msg msg={msg} />
				<Done msg={done} />
			</div>
			<section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
				<div>
					<h2 className="font-bold font-heading text-xl">
						For everyone who sends it
					</h2>
					<p className="text-muted-foreground text-sm">
						Happens on every response that has a person record.
					</p>
				</div>
				<form action={saveFormSettingsFormAction} className="grid gap-4">
					<input type="hidden" name="id" value={form.id} />
					<input type="hidden" name="section" value="automations" />
					<input type="hidden" name="back" value={here} />
					<label className="grid gap-1 text-sm">
						<span className="flex items-center gap-1.5 font-medium">
							<Tag className="size-4 text-hc-accent" aria-hidden /> Add a tag
						</span>
						<select
							name="tagId"
							defaultValue={form.tagId ?? ""}
							className={fieldCls}
						>
							<option value="">No tag</option>
							{tags.map((t) => (
								<option key={t.id} value={t.id}>
									{t.name}
								</option>
							))}
						</select>
					</label>
					<label className="grid gap-1 text-sm">
						<span className="flex items-center gap-1.5 font-medium">
							<Workflow className="size-4 text-hc-coral" aria-hidden /> Add to a
							workflow
						</span>
						<select
							name="workflowId"
							defaultValue={form.workflowId ?? ""}
							className={fieldCls}
						>
							<option value="">No workflow</option>
							{workflows.map((w) => (
								<option key={w.id} value={w.id}>
									{w.name}
								</option>
							))}
						</select>
						<span className="text-muted-foreground text-xs">
							Good for a connect card: every guest gets a follow-up.
						</span>
					</label>
					<div>
						<Button type="submit">Save</Button>
					</div>
				</form>
			</section>

			<section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
				<div>
					<h2 className="font-bold font-heading text-xl">
						Based on their answers
					</h2>
					<p className="text-muted-foreground text-sm">
						Workflow questions add people to a workflow only when they pick that
						answer — like “I&rsquo;d like to get baptized” → Baptism.
					</p>
				</div>
				{questions.length === 0 ? (
					<p className="rounded-xl border border-dashed p-4 text-muted-foreground text-sm">
						No workflow questions yet. On the Fields tab, add one from “Workflow
						questions” on the right.
					</p>
				) : (
					<ul className="flex flex-col gap-3">
						{questions.map(({ f, map }) => (
							<li key={f.id} className="rounded-xl border border-border p-3">
								<p className="font-semibold">{f.label}</p>
								{map && Object.keys(map).length ? (
									<ul className="mt-1 flex flex-col gap-1 text-sm">
										{Object.entries(map).map(([ans, wid]) => (
											<li key={ans}>
												<span className="font-medium">
													{f.type === "single_checkbox"
														? "Ticked"
														: ans === "yes"
															? "Yes"
															: ans}
												</span>{" "}
												→ {wfName(wid)}
											</li>
										))}
									</ul>
								) : (
									<p className="text-hc-coral text-sm">
										No workflow picked yet.
									</p>
								)}
							</li>
						))}
					</ul>
				)}
				<div>
					<Button asChild variant="outline">
						<Link href={`/people/forms/${form.id}`}>
							Edit on the Fields tab
						</Link>
					</Button>
				</div>
			</section>
		</main>
	);
}
