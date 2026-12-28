// Fields tab (docs/07 § 135): the full-page builder.

import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { FormBuilder } from "@/modules/forms/components/form-builder";
import { getForm } from "@/modules/forms/queries";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";
import { workflowChoices } from "@/modules/workflows/queries";

export const dynamic = "force-dynamic";

export default async function FormFieldsPage({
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
	const [form, workflows] = await Promise.all([
		getForm(user, id),
		workflowChoices(user),
	]);
	if (!form) notFound();
	return (
		<main className="flex w-full flex-col gap-4">
			<Msg msg={msg} />
			<Done msg={done} />
			<FormBuilder
				form={{
					id: form.id,
					title: form.title,
					description: form.description,
				}}
				fields={form.fields}
				workflows={workflows}
			/>
		</main>
	);
}
