// Backdrops for Heart City Present (docs/07 § 125): your own graphics and
// looping motion backgrounds, shown behind lyrics, scripture and points.
import { Music } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	archiveBackdropFormAction,
	renameBackdropFormAction,
	setDefaultBackdropFormAction,
} from "@/modules/present/actions";
import { BackdropPreview } from "@/modules/present/components/backdrop-tile";
import { BackdropUpload } from "@/modules/present/components/backdrop-upload";
import { listBackdrops } from "@/modules/present/queries";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Backdrops" };

const mb = (n: number) =>
	`${(n / 1024 / 1024).toFixed(n < 1024 * 1024 ? 2 : 1)} MB`;

export default async function BackdropsPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "present.view")) notFound();
	const sp = await searchParams;
	const { rows, defaultBackdropId, storageReady } = await listBackdrops(user);
	const edit = can(user, "present.edit");
	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/services", label: "Services" }}
				title="Backdrops"
				description="Pictures and looping motion videos to show behind your words. Pick one for a whole service, or a different one for any item."
				actions={
					<Button asChild variant="outline">
						<Link href="/services/songs">
							<Music className="size-4" aria-hidden="true" />
							Songs
						</Link>
					</Button>
				}
			/>
			<Msg msg={sp.msg} />
			<Done msg={sp.done} />
			{edit ? (
				<section className="grid gap-4 rounded-3xl border bg-card p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
					<div className="flex flex-col gap-2 text-sm">
						<h2 className="font-semibold text-lg">Add backdrops</h2>
						<p className="text-muted-foreground">
							Pictures (JPG, PNG, WebP) or videos (MP4, MOV, WebM), up to 50 MB
							each. Videos play silently on a loop. For motion backgrounds you
							find online, download the file first (only from sites that let
							churches use them), then upload it here.
						</p>
						<p className="text-muted-foreground">
							Best size: 1920 × 1080 (16:9). Darker backgrounds keep words easy
							to read.
						</p>
					</div>
					<div className="flex flex-col justify-center gap-3">
						{storageReady ? (
							<BackdropUpload />
						) : (
							<p className="rounded-xl bg-amber-50 p-3 text-amber-900 text-sm dark:bg-amber-950 dark:text-amber-100">
								File storage isn't set up yet, so uploads are off.
							</p>
						)}
						<form
							action={setDefaultBackdropFormAction}
							className="flex flex-wrap items-end gap-2"
						>
							<label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
								<span className="font-medium">Church default backdrop</span>
								<select
									name="backdropId"
									defaultValue={defaultBackdropId ?? ""}
									className="h-11 rounded-md border border-input bg-transparent px-2 text-base"
								>
									<option value="">Plain dark background</option>
									{rows.map((r) => (
										<option key={r.id} value={r.id}>
											{r.name}
										</option>
									))}
								</select>
							</label>
							<Button type="submit" variant="outline">
								Save
							</Button>
						</form>
					</div>
				</section>
			) : null}
			{rows.length === 0 ? (
				<p className="rounded-3xl border border-dashed p-8 text-center text-muted-foreground text-sm">
					No backdrops yet.
				</p>
			) : (
				<ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
					{rows.map((b) => (
						<li
							key={b.id}
							className="flex flex-col gap-2 rounded-2xl border bg-card p-2"
						>
							<BackdropPreview b={b} />
							<div className="flex flex-col gap-2 px-1 pb-1">
								{edit ? (
									<form
										action={renameBackdropFormAction}
										className="flex gap-2"
									>
										<input type="hidden" name="id" value={b.id} />
										<label htmlFor={`bd-${b.id}`} className="sr-only">
											Name
										</label>
										<Input
											id={`bd-${b.id}`}
											name="name"
											defaultValue={b.name}
											maxLength={80}
										/>
										<Button type="submit" variant="outline">
											Save
										</Button>
									</form>
								) : (
									<p className="font-semibold">{b.name}</p>
								)}
								<div className="flex items-center justify-between gap-2 text-muted-foreground text-xs">
									<span>
										{b.kind === "video" ? "Motion video" : "Picture"} ·{" "}
										{mb(b.sizeBytes)}
										{b.id === defaultBackdropId ? " · Church default" : ""}
									</span>
									{edit ? (
										<form action={archiveBackdropFormAction}>
											<input type="hidden" name="id" value={b.id} />
											<Button type="submit" variant="ghost" size="sm">
												Remove
											</Button>
										</form>
									) : null}
								</div>
							</div>
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
