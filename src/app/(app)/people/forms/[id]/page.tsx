import { ArrowDown, ArrowUp } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import {
	VisibilityChoice,
	VisibilityPill,
} from "@/components/visibility-choice";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	addFieldFormAction,
	deleteFormFormAction,
	moveFieldFormAction,
	removeFieldFormAction,
	saveFormSettingsFormAction,
	updateFieldFormAction,
} from "@/modules/forms/actions";
import { FieldInputs } from "@/modules/forms/components/field-inputs";
import { getForm, tagChoices } from "@/modules/forms/queries";
import {
	fieldTypeLabel,
	MAX_FIELDS,
	PERSON_FIELDS,
} from "@/modules/forms/rules";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import { InviteSection } from "@/modules/invites/components/invite-section";
import {
	areaCls,
	Done,
	fieldCls,
	Msg,
} from "@/modules/service-planning/components/plan-ui";
import { workflowChoices } from "@/modules/workflows/queries";

export const dynamic = "force-dynamic";

function Toggle({
	name,
	label,
	hint,
	checked,
}: {
	name: string;
	label: string;
	hint: string;
	checked: boolean;
}) {
	return (
		<label className="flex items-start gap-2 text-sm">
			<input
				type="checkbox"
				name={name}
				defaultChecked={checked}
				className="mt-0.5 size-4 accent-primary"
			/>
			<span>
				{label}
				<span className="block text-muted-foreground text-xs">{hint}</span>
			</span>
		</label>
	);
}

export default async function FormBuilderPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	if (!can(user, "forms.manage")) {
		if (can(user, "forms.submissions"))
			redirect(`/people/forms/${id}/responses`);
		notFound();
	}
	const { msg, done } = await searchParams;
	const [form, tags, workflows] = await Promise.all([
		getForm(user, id),
		tagChoices(user),
		workflowChoices(user),
	]);
	if (!form) notFound();
	const here = `/people/forms/${form.id}`;
	const mapped = new Set(form.fields.map((f) => f.mapsTo));
	const makesRecord =
		mapped.has("first_name") && mapped.has("last_name") && mapped.has("email");
	const mapLabel = (m: string | null) =>
		PERSON_FIELDS.find((p) => p.value === m)?.label;

	return (
		<main className="flex w-full flex-col gap-5">
			<BackLink href="/people/forms">Forms</BackLink>
			<div className="flex flex-wrap items-start gap-3">
				<div className="min-w-0 flex-1">
					<h1 className="font-bold font-heading text-2xl">{form.title}</h1>
					<p className="mt-1 flex flex-wrap items-center gap-2 text-muted-foreground text-sm">
						<VisibilityPill value={form.isOpen ? "link" : "private"} />
						{form.isOpen
							? "Anyone with the link can fill it in."
							: "Only staff can open it — try it out, then pick Link only."}
					</p>
				</div>
				{can(user, "forms.submissions") ? (
					<Button asChild size="sm" variant="outline">
						<Link href={`${here}/responses`}>
							Responses ({form.total}
							{form.fresh > 0 ? `, ${form.fresh} new` : ""})
						</Link>
					</Button>
				) : null}
			</div>
			<Msg msg={msg} />
			<Done msg={done} />

			<InviteSection
				kind="form"
				id={form.id}
				title={form.title}
				note="Put it on the website, in an email, on a slide or a poster."
				blocked={
					form.isOpen
						? null
						: "This form is Private, so only staff can open it. Try it out with Preview, then pick Link only under Settings to share it."
				}
			/>
			<div className="flex flex-wrap items-center gap-2">
				<Button asChild variant="outline">
					<Link href={`/forms/${form.id}`} target="_blank">
						Preview
					</Link>
				</Button>
				{!makesRecord && !form.requireSignIn ? (
					<p className="text-muted-foreground text-xs">
						Tip: with first name, last name and email questions saved to the
						profile, a new person who fills this in gets a Visitor record.
					</p>
				) : null}
			</div>

			<section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
				<h2 className="font-semibold">Settings</h2>
				<form action={saveFormSettingsFormAction} className="grid gap-3">
					<input type="hidden" name="id" value={form.id} />
					<input type="hidden" name="back" value={here} />
					<label className="grid gap-1 text-sm">
						<span className="font-medium">Title</span>
						<input
							name="title"
							required
							defaultValue={form.title}
							className={fieldCls}
						/>
					</label>
					<label className="grid gap-1 text-sm">
						<span className="font-medium">Description</span>
						<textarea
							name="description"
							rows={2}
							defaultValue={form.description ?? ""}
							className={areaCls}
						/>
					</label>
					<label className="grid gap-1 text-sm">
						<span className="font-medium">Thank-you message</span>
						<textarea
							name="confirmationMessage"
							rows={2}
							defaultValue={form.confirmationMessage ?? ""}
							className={areaCls}
						/>
					</label>
					<label className="grid gap-1 text-sm">
						<span className="font-medium">Add a tag to the person</span>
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
						<span className="font-medium">Start a follow-up workflow</span>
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
							Adds the person to it when they send the form (only when
							there&rsquo;s a record for them).
						</span>
					</label>
					<VisibilityChoice
						name="visibility"
						defaultValue={form.isOpen ? "link" : "private"}
						choices={["private", "link"]}
						help={{
							private:
								"A draft. Staff can open the link and send a test; nobody else can.",
							link: "Anyone you send the link to can fill it in. Forms aren't listed in the members app.",
						}}
					/>
					<Toggle
						name="requireSignIn"
						label="Sign-in needed"
						hint="Only people with an account can send it."
						checked={form.requireSignIn}
					/>
					<Toggle
						name="notifyStaff"
						label="Tell staff about new responses"
						hint="Admins and staff get an app alert and email (name only, never the answers)."
						checked={form.notifyStaff}
					/>
					<div>
						<Button type="submit" size="sm">
							Save settings
						</Button>
					</div>
				</form>
			</section>

			<section className="flex flex-col gap-3">
				<h2 className="font-semibold">Questions</h2>
				{form.fields.length === 0 ? (
					<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
						No questions yet. Add one below.
					</p>
				) : (
					<ol className="flex flex-col gap-2">
						{form.fields.map((f, i) => (
							<li
								key={f.id}
								className="rounded-2xl border border-border bg-card"
							>
								<div className="flex items-start gap-2 p-3">
									<div className="min-w-0 flex-1">
										<p className="font-medium">
											{f.label}
											{f.required ? (
												<span className="text-rose-600"> *</span>
											) : null}
										</p>
										<p className="text-muted-foreground text-xs">
											{fieldTypeLabel(f.type)}
											{f.mapsTo ? ` · Saves to ${mapLabel(f.mapsTo)}` : ""}
											{f.options.length > 0
												? ` · ${f.options.length} choices`
												: ""}
										</p>
									</div>
									<form action={moveFieldFormAction}>
										<input type="hidden" name="id" value={f.id} />
										<input type="hidden" name="dir" value="up" />
										<input type="hidden" name="back" value={here} />
										<Button
											type="submit"
											size="icon"
											variant="ghost"
											disabled={i === 0}
											aria-label={`Move “${f.label}” up`}
										>
											<ArrowUp className="size-4" />
										</Button>
									</form>
									<form action={moveFieldFormAction}>
										<input type="hidden" name="id" value={f.id} />
										<input type="hidden" name="dir" value="down" />
										<input type="hidden" name="back" value={here} />
										<Button
											type="submit"
											size="icon"
											variant="ghost"
											disabled={i === form.fields.length - 1}
											aria-label={`Move “${f.label}” down`}
										>
											<ArrowDown className="size-4" />
										</Button>
									</form>
								</div>
								<details className="border-border border-t px-3 py-2">
									<summary className="cursor-pointer text-muted-foreground text-sm">
										Edit
									</summary>
									<form
										action={updateFieldFormAction}
										className="mt-3 grid gap-3"
									>
										<input type="hidden" name="id" value={f.id} />
										<input type="hidden" name="back" value={here} />
										<FieldInputs prefix={f.id} value={f} />
										<div>
											<Button type="submit" size="sm">
												Save question
											</Button>
										</div>
									</form>
									<form action={removeFieldFormAction} className="mt-2">
										<input type="hidden" name="id" value={f.id} />
										<input type="hidden" name="back" value={here} />
										<ConfirmSubmit
											message="Remove this question? Answers already sent keep it."
											className="text-rose-600"
										>
											Remove question
										</ConfirmSubmit>
									</form>
								</details>
							</li>
						))}
					</ol>
				)}
				{form.fields.length < MAX_FIELDS ? (
					<details className="rounded-2xl border border-border bg-card p-4">
						<summary className="cursor-pointer font-medium">
							Add a question
						</summary>
						<form action={addFieldFormAction} className="mt-3 grid gap-3">
							<input type="hidden" name="formId" value={form.id} />
							<input type="hidden" name="back" value={here} />
							<FieldInputs prefix="new" />
							<div>
								<Button type="submit" size="sm">
									Add question
								</Button>
							</div>
						</form>
					</details>
				) : null}
			</section>

			<section className="flex flex-col gap-2 rounded-2xl border border-rose-200 p-4 dark:border-rose-900">
				<h2 className="font-semibold">Delete form</h2>
				<p className="text-muted-foreground text-sm">
					The link stops working and its responses are hidden. Ask your
					developer if you ever need one back.
				</p>
				<form action={deleteFormFormAction}>
					<input type="hidden" name="id" value={form.id} />
					<ConfirmSubmit
						message="Delete this form? The link stops working."
						variant="outline"
						className="text-rose-600"
					>
						Delete form
					</ConfirmSubmit>
				</form>
			</section>
		</main>
	);
}
