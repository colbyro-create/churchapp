// Settings tab (docs/07 § 135): who can open it, the thank-you message,
// staff alerts, the share link + QR, and delete.

import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { VisibilityChoice } from "@/components/visibility-choice";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	deleteFormFormAction,
	saveFormSettingsFormAction,
} from "@/modules/forms/actions";
import { getForm } from "@/modules/forms/queries";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import { InviteSection } from "@/modules/invites/components/invite-section";
import {
	areaCls,
	Done,
	Msg,
} from "@/modules/service-planning/components/plan-ui";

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
		<label className="flex min-h-11 items-start gap-3 text-sm">
			<input
				type="checkbox"
				name={name}
				defaultChecked={checked}
				className="mt-0.5 size-5 accent-hc-teal"
			/>
			<span>
				<span className="font-medium">{label}</span>
				<span className="block text-muted-foreground">{hint}</span>
			</span>
		</label>
	);
}

export default async function FormSettingsPage({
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
	const form = await getForm(user, id);
	if (!form) notFound();
	const here = `/people/forms/${form.id}/settings`;

	return (
		<main className="grid w-full items-start gap-5 lg:grid-cols-2">
			<div className="flex flex-col gap-5 lg:col-span-2">
				<Msg msg={msg} />
				<Done msg={done} />
			</div>
			<section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
				<h2 className="font-bold font-heading text-xl">Settings</h2>
				<form action={saveFormSettingsFormAction} className="grid gap-4">
					<input type="hidden" name="id" value={form.id} />
					<input type="hidden" name="section" value="settings" />
					<input type="hidden" name="back" value={here} />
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
					<label className="grid gap-1 text-sm">
						<span className="font-medium">Thank-you message</span>
						<textarea
							name="confirmationMessage"
							rows={3}
							defaultValue={form.confirmationMessage ?? ""}
							className={areaCls}
						/>
						<span className="text-muted-foreground text-xs">
							Shown after they send it. Say what happens next — “A pastor will
							reach out this week.”
						</span>
					</label>
					<Toggle
						name="requireSignIn"
						label="Sign-in needed"
						hint="Only people with an account can send it (their details fill in for them)."
						checked={form.requireSignIn}
					/>
					<Toggle
						name="notifyStaff"
						label="Tell staff about new responses"
						hint="Admins and staff get an app alert and email (name only, never the answers)."
						checked={form.notifyStaff}
					/>
					<div>
						<Button type="submit">Save settings</Button>
					</div>
				</form>
			</section>

			<div className="flex flex-col gap-5">
				<div id="share" className="scroll-mt-4">
					<InviteSection
						kind="form"
						id={form.id}
						title={form.title}
						note="Put it on the website, in an email, on a slide or a poster."
						blocked={
							form.isOpen
								? null
								: "This form is Private, so only staff can open it. Try it with View, then pick Link only to share it."
						}
					/>
				</div>
				<section
					id="delete"
					className="flex scroll-mt-4 flex-col gap-2 rounded-2xl border border-rose-200 p-5 dark:border-rose-900"
				>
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
			</div>
		</main>
	);
}
