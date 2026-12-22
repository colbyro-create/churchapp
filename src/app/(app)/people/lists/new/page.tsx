import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { createListFormAction } from "@/modules/lists/actions";
import { ListPreview, PREVIEW_ROWS } from "@/modules/lists/components/preview";
import { RulesForm } from "@/modules/lists/components/rules-form";
import { summarize } from "@/modules/lists/describe";
import { ruleOptions, rulesFromParams } from "@/modules/lists/page-data";
import { runListRules } from "@/modules/lists/queries";
import { EMPTY_RULES } from "@/modules/lists/rules";

export const dynamic = "force-dynamic";

export default async function NewListPage({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "lists.manage")) notFound();
	const fromUrl = rulesFromParams(await searchParams);
	const rules = fromUrl?.rules ?? EMPTY_RULES;
	const options = await ruleOptions(user);
	const preview = fromUrl
		? await runListRules(user, rules, { take: PREVIEW_ROWS })
		: null;

	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/people/lists", label: "Lists" }}
				title="New list"
			/>
			<RulesForm
				previewHref="/people/lists/new"
				saveAction={createListFormAction}
				saveLabel="Save list"
				name={fromUrl?.name ?? ""}
				rules={rules}
				{...options}
			/>
			{preview ? (
				<ListPreview
					rows={preview.rows}
					total={preview.total}
					summary={summarize(rules, options)}
				/>
			) : null}
		</main>
	);
}
