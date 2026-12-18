// Settings → Home picture (docs/07 § 90): the photo and/or short silent
// video behind the members app Home's Sunday card. Admin only (home.manage).

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { signedImageUrl } from "@/lib/storage/image-url";
import { isStorageConfigured, signDownload } from "@/lib/storage/s3";
import {
	HomeFocusPicker,
	HomePhotoPicker,
	HomeVideoPicker,
} from "@/modules/congregation/components/home-hero-forms";
import { getHomeHero } from "@/modules/congregation/home-queries";

export const metadata: Metadata = { title: "Home picture" };
export const dynamic = "force-dynamic";

export default async function HomePicturePage() {
	const user = await getCurrentUser();
	if (!can(user, "home.manage")) redirect("/admin");
	const hero = await getHomeHero();
	const storageOn = isStorageConfigured();
	const [imageUrl, videoUrl] = await Promise.all([
		signedImageUrl(hero.imageKey),
		hero.videoKey && storageOn
			? signDownload(hero.videoKey, 3600).catch(() => null)
			: null,
	]);
	return (
		<div className="flex flex-col gap-6">
			<header>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Home picture
				</h1>
				<p className="mt-1 max-w-2xl text-muted-foreground">
					The photo or short video behind the Sunday card at the top of the
					members app Home. With neither, the card is plain teal.
				</p>
			</header>

			{!storageOn ? (
				<p className="rounded-2xl bg-hc-sun/25 p-4 text-sm">
					Picture storage isn&rsquo;t set up yet, so photos and videos
					can&rsquo;t be uploaded. Add the STORAGE settings in Vercel (the same
					ones group pictures use).
				</p>
			) : null}

			<div className="grid gap-6 lg:grid-cols-2">
				<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5">
					<h2 className="font-extrabold font-heading text-xl">Photo</h2>
					<p className="text-muted-foreground text-sm">
						For example, one of our pastors preaching. Also shown while the
						video loads.
					</p>
					{imageUrl ? (
						// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
						<img
							src={imageUrl}
							alt="Current Home background"
							className="max-h-72 w-full rounded-2xl bg-black object-contain"
						/>
					) : null}
					{storageOn ? <HomePhotoPicker hasImage={!!hero.imageKey} /> : null}
				</section>
				{imageUrl ? (
					<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5 lg:col-span-2">
						<HomeFocusPicker
							key={hero.imageKey}
							imageUrl={imageUrl}
							initial={{ x: hero.focusX, y: hero.focusY }}
						/>
					</section>
				) : null}
				<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5">
					<h2 className="font-extrabold font-heading text-xl">Silent video</h2>
					<p className="text-muted-foreground text-sm">
						A short clip that loops behind the words, with no sound. Shown
						instead of the photo when both are set.
					</p>
					{videoUrl ? (
						<video
							src={videoUrl}
							className="aspect-video w-full rounded-2xl bg-black object-cover"
							muted
							loop
							autoPlay
							playsInline
							controls
						/>
					) : null}
					{storageOn ? <HomeVideoPicker hasVideo={!!hero.videoKey} /> : null}
				</section>
			</div>
		</div>
	);
}
