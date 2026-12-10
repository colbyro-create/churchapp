// Congregation app — open spots you can take (docs/07 § 48): positions
// you're on the team for, on teams with sign-up sheets (or a spot someone
// gave up on an "open to the team" team), on days you're free.
import { HandHeart } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { claimOpenSpotFormAction } from "@/modules/scheduling/actions";
import { openSpotsFor } from "@/modules/scheduling/coverage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Open spots" };

export default async function OpenSpotsPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string }>;
}) {
	const user = await getCurrentUser();
	const { msg } = await searchParams;
	const spots = user.personId ? await openSpotsFor(user.personId) : [];
	const byPlan = new Map<string, typeof spots>();
	for (const s of spots)
		byPlan.set(s.planId, [...(byPlan.get(s.planId) ?? []), s]);
	return (
		<main className="flex flex-col gap-5">
			<Link
				href="/my/serving"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Serving
			</Link>
			<header>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Open spots
				</h1>
				<p className="text-muted-foreground text-sm">
					Spots on your teams that still need someone. Tap one to take it.
				</p>
			</header>
			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}
			{byPlan.size === 0 ? (
				<div className="hc-card flex flex-col items-center gap-3 px-6 py-12 text-center">
					<HandHeart className="size-8 text-hc-teal" aria-hidden="true" />
					<p className="font-bold font-heading">No open spots right now</p>
					<p className="max-w-sm text-muted-foreground text-sm">
						When a spot on your team opens up, it shows here, and you may get a
						message asking if you can take it.
					</p>
				</div>
			) : (
				[...byPlan.values()].map((list) => {
					const first = list[0];
					if (!first) return null;
					return (
						<section
							key={first.planId}
							className="hc-card flex flex-col gap-2 p-4"
						>
							<h2 className="font-bold font-heading">{first.planTitle}</h2>
							<p className="text-muted-foreground text-sm">
								{formatInCampusTz(first.startsAt, first.timezone, "long")}
							</p>
							<ul className="flex flex-col divide-y">
								{list.map((s) => (
									<li
										key={s.positionId}
										className="flex items-center gap-3 py-2 last:pb-0"
									>
										<span className="min-w-0 flex-1">
											<span className="block font-semibold">
												{s.positionName}
											</span>
											<span className="block text-muted-foreground text-xs">
												{s.teamName}
											</span>
										</span>
										<form action={claimOpenSpotFormAction}>
											<input type="hidden" name="planId" value={s.planId} />
											<input
												type="hidden"
												name="positionId"
												value={s.positionId}
											/>
											<input
												type="hidden"
												name="back"
												value="/my/serving/open"
											/>
											<Button type="submit" size="sm" className="rounded-xl">
												I'll take it
											</Button>
										</form>
									</li>
								))}
							</ul>
						</section>
					);
				})
			)}
		</main>
	);
}
