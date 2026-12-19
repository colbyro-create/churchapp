// Leader app — edit a page (docs/07 § 110): words, picture, who can see it.
import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { pillLink } from "@/components/big-tabs";
import { WideImagePicker } from "@/components/media/wide-image-picker";
import { Button } from "@/components/ui/button";
import { VisibilityPill } from "@/components/visibility-choice";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { isStorageConfigured } from "@/lib/storage/s3";
import { getChurchPlace } from "@/modules/calendar/queries";
import { dayKey } from "@/modules/page-views/keys";
import {
	deletePageFormAction,
	removePageImageAction,
	uploadPageImageAction,
} from "@/modules/pages/actions";
import { PageEditor } from "@/modules/pages/components/page-editor";
import { getPageForEdit } from "@/modules/pages/queries";

export const metadata: Metadata = { title: "Edit page" };
export const dynamic = "force-dynamic";

export default async function EditPagePage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ saved?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "pages.manage")) notFound();
	const [{ id }, { saved }] = await Promise.all([params, searchParams]);
	const [page, { timezone }] = await Promise.all([
		getPageForEdit(user, id),
		getChurchPlace(),
	]);
	if (!page) notFound();
	const ymd = (d: Date | null) => (d ? dayKey(d, timezone) : "");
	return (
		<main className="flex w-full flex-col gap-5">
			<BackLink href="/announcements">News &amp; pages</BackLink>
			<div className="flex flex-wrap items-center gap-3">
				<h1 className="font-bold font-heading text-2xl">{page.title}</h1>
				<VisibilityPill value={page.visibility} />
			</div>
			{saved ? (
				<p role="status" className="rounded-xl bg-hc-teal/15 p-3 text-sm">
					Saved.
				</p>
			) : null}
			<div className="flex flex-wrap gap-2">
				<a
					href={`/my/news/${page.slug}`}
					target="_blank"
					rel="noopener noreferrer"
					className={pillLink}
				>
					<ExternalLink aria-hidden="true" />
					Open in the members app
				</a>
				{page.visibility !== "private" ? (
					<a
						href={`/news/${page.slug}`}
						target="_blank"
						rel="noopener noreferrer"
						className={pillLink}
					>
						<ExternalLink aria-hidden="true" />
						Link to share
					</a>
				) : null}
			</div>

			{isStorageConfigured() ? (
				<section className="flex max-w-3xl flex-col gap-2">
					<h2 className="font-semibold">Picture</h2>
					<WideImagePicker
						id={page.id}
						idField="pageId"
						hasImage={!!page.imageKey}
						upload={uploadPageImageAction}
						remove={removePageImageAction}
					/>
				</section>
			) : null}

			<PageEditor
				initial={{
					id: page.id,
					title: page.title,
					slug: page.slug,
					summary: page.summary ?? "",
					body: page.body,
					buttonLabel: page.buttonLabel ?? "",
					buttonUrl: page.buttonUrl ?? "",
					visibility: page.visibility,
					onHome: page.onHome,
					homeFrom: ymd(page.homeFrom),
					homeUntil: ymd(page.homeUntil),
					sortOrder: String(page.sortOrder),
				}}
			/>

			<form
				action={deletePageFormAction}
				className="flex max-w-3xl flex-col items-start gap-2 border-border border-t pt-5"
			>
				<input type="hidden" name="id" value={page.id} />
				<p className="text-muted-foreground text-sm">
					Deleting takes it off News and Home, and its link stops working.
				</p>
				<Button type="submit" variant="destructive">
					Delete page
				</Button>
			</form>
		</main>
	);
}
