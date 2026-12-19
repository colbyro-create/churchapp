// Members app — one announcement or page (docs/07 § 110). Public and Link
// only open for everyone; staff can preview Private ones.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { PreviewBanner } from "@/components/visibility-choice";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { signedImageUrl } from "@/lib/storage/image-url";
import { InviteButton } from "@/modules/invites/components/invite-button";
import { memberInvite } from "@/modules/invites/links";
import { INVITE_KICKER } from "@/modules/invites/rules";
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
	const [imageUrl, invite] = await Promise.all([
		signedImageUrl(page.imageKey),
		page.visibility === "private" ? null : memberInvite("page", page.id),
	]);
	return (
		<main className="flex flex-col gap-5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<BackLink href="/my/news">News</BackLink>
				{invite ? (
					<InviteButton
						{...invite}
						title={page.title}
						kicker={INVITE_KICKER.page}
						detail={page.summary}
						label="Share"
					/>
				) : null}
			</div>
			<PreviewBanner value={page.visibility} what="this page" />
			<PageView page={page} imageUrl={imageUrl} />
		</main>
	);
}
