// New sermon series (docs/07 § 62). Art is added on the next page.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	areaCls,
	Field,
	fieldCls,
	Msg,
} from "@/modules/service-planning/components/plan-ui";
import { createSeriesFormAction } from "@/modules/service-planning/series-actions";

export const metadata: Metadata = { title: "New series" };

export default async function NewSeriesPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "serviceplan.update")) notFound();
	const { msg } = await searchParams;
	return (
		<main className="mx-auto flex w-full max-w-xl flex-col gap-5">
			<Link
				href="/services/series"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Sermon series
			</Link>
			<h1 className="font-extrabold font-heading text-2xl tracking-tight">
				New series
			</h1>
			<Msg msg={msg} />
			<form
				action={createSeriesFormAction}
				className="flex flex-col gap-4 rounded-3xl border bg-card p-4"
			>
				<Field label="Series title" htmlFor="title">
					<input
						id="title"
						name="title"
						required
						maxLength={120}
						placeholder="e.g. The Table"
						className={fieldCls}
					/>
				</Field>
				<Field
					label="Description (optional)"
					htmlFor="description"
					hint="A sentence or two about the series, for your team."
				>
					<textarea
						id="description"
						name="description"
						maxLength={1000}
						className={areaCls}
					/>
				</Field>
				<p className="text-muted-foreground text-xs">
					Next you can add the series art and pick the weeks it runs.
				</p>
				<div>
					<Button type="submit">Create series</Button>
				</div>
			</form>
		</main>
	);
}
