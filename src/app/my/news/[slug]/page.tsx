// Members app — one announcement or page (docs/07 § 110). Public and Link
// only open for everyone; staff can preview Private ones.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { PreviewBanner } from "@/components/visibility-choice";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { signedImageUrl } from "@/lib/storage/image-url";
import { PageView } from "@/modules/pages/components/page-view";
import { getPageBySlug } from "@/modules/pages/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "News" };

export default async function NewsItemPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const { slug } = await params;
	const user = await getCurrentUser();
	const page = await getPageBySlug(slug, {
		preview: can(user, "pages.manage"),
	});
	if (!page) notFound();
	const imageUrl = await signedImageUrl(page.imageKey);
	return (
		<main className="flex flex-col gap-5">
			<BackLink href="/my/news">News</BackLink>
			<PreviewBanner value={page.visibility} what="this page" />
			<PageView page={page} imageUrl={imageUrl} />
		</main>
	);
}
