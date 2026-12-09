import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { updateListFormAction } from "@/modules/lists/actions";
import { ListPreview, PREVIEW_ROWS } from "@/modules/lists/components/preview";
import { RulesForm } from "@/modules/lists/components/rules-form";
import { summarize } from "@/modules/lists/describe";
import { ruleOptions, rulesFromParams } from "@/modules/lists/page-data";
import { getSavedList, runListRules } from "@/modules/lists/queries";

export const dynamic = "force-dynamic";

export default async function EditListPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const list = await getSavedList(user, id);
	if (!list || !list.canEdit) notFound();
	const fromUrl = rulesFromParams(await searchParams);
	const rules = fromUrl?.rules ?? list.rules;
	const options = await ruleOptions(user);
	const preview = fromUrl
		? await runListRules(user, rules, { take: PREVIEW_ROWS })
		: null;

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href={`/people/lists/${id}`}
				className="text-muted-foreground text-sm hover:underline"
			>
				← {list.name}
			</Link>
			<h1 className="font-bold font-heading text-2xl">Edit list</h1>
			<RulesForm
				previewHref={`/people/lists/${id}/edit`}
				saveAction={updateListFormAction}
				saveLabel="Save changes"
				listId={id}
				name={fromUrl?.name || list.name}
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
