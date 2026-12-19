// Website — one announcement or page, no sign-in needed (docs/07 § 110).
// Public and Link only open for anyone; signed-in staff can preview Private.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PreviewBanner } from "@/components/visibility-choice";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { isSignedIn } from "@/lib/auth/signed-in";
import { signedImageUrl } from "@/lib/storage/image-url";
import { PageView } from "@/modules/pages/components/page-view";
import { getPageBySlug } from "@/modules/pages/queries";

export const dynamic = "force-dynamic";

export async function generateMetadata({
	params,
}: {
	params: Promise<{ slug: string }>;
}): Promise<Metadata> {
	const { slug } = await params;
	const page = await getPageBySlug(slug);
	return {
		title: page ? `${page.title} · Heart City Church` : "Heart City Church",
		description: page?.summary ?? undefined,
		robots: page?.visibility === "public" ? undefined : { index: false },
	};
}

export default async function PublicNewsPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const { slug } = await params;
	const user = (await isSignedIn()) ? await getCurrentUser() : null;
	const page = await getPageBySlug(slug, {
		preview: user ? can(user, "pages.manage") : false,
	});
	if (!page) notFound();
	const imageUrl = await signedImageUrl(page.imageKey);
	return (
		<main className="flex flex-col gap-5">
			<PreviewBanner value={page.visibility} what="this page" />
			<PageView page={page} imageUrl={imageUrl} />
		</main>
	);
}
