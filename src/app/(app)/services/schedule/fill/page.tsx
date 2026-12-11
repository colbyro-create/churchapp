// "Fill open spots" (docs/07 § 60): suggested people for every open box in
// the matrix. Untick anyone you don't want, then schedule them all at once.
// Each person gets the usual email + app notification to accept or decline.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { churchTodayKey } from "@/modules/groups/queries";
import { fillOpenSpotsFormAction } from "@/modules/scheduling/actions";
import {
	type FillPreviewRow,
	getFillPreview,
	matrixPlanIds,
} from "@/modules/scheduling/matrix";
import {
	matrixQuery,
	parseMatrixParams,
	type RawMatrixParams,
} from "@/modules/scheduling/matrix-params";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Fill open spots" };

const dayTitle = (day: string) =>
	new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
		timeZone: "UTC",
		weekday: "long",
		month: "long",
		day: "numeric",
	});

export default async function FillPage({
	searchParams,
}: {
	searchParams: Promise<RawMatrixParams>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "serviceplan.assign")) notFound();
	const params = parseMatrixParams(await searchParams, await churchTodayKey());
	const planIds = await matrixPlanIds(user, params);
	const preview = await getFillPreview(user, planIds);
	const back = `/services/schedule?${matrixQuery(params)}`;

	// Group by service: "Sunday, December 20 · Sunday Service".
	const groups = new Map<string, FillPreviewRow[]>();
	for (const r of preview.rows) {
		const k = `${r.day}|${r.planId}`;
		groups.set(k, [...(groups.get(k) ?? []), r]);
	}

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href={back}
				className="text-muted-foreground text-sm hover:underline"
			>
				← Matrix
			</Link>
			<div>
				<h1 className="font-extrabold font-heading text-2xl tracking-tight">
					Fill open spots
				</h1>
				<p className="text-muted-foreground text-sm">
					Picked from each position's team: never someone blocked out, already
					serving that day, who said no, or past how often they want to serve.
					Whoever has served least goes first. Children are never picked
					automatically.
				</p>
			</div>

			{preview.rows.length === 0 ? (
				<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
					Nobody free to fill these spots. Add people to the teams, or pick
					someone by hand in the matrix.
				</p>
			) : (
				<form action={fillOpenSpotsFormAction} className="flex flex-col gap-4">
					<input type="hidden" name="back" value={back} />
					{planIds.map((id) => (
						<input key={id} type="hidden" name="plan" value={id} />
					))}
					{[...groups.entries()].map(([k, rows]) => (
						<section
							key={k}
							className="flex flex-col rounded-2xl border bg-card"
						>
							<h2 className="border-b px-4 py-2 font-semibold text-sm">
								{dayTitle(rows[0]?.day ?? "")}
								<span className="font-normal text-muted-foreground">
									{" "}
									· {rows[0]?.planTitle}
								</span>
							</h2>
							<ul className="divide-y">
								{rows.map((r) => (
									<li key={`${r.positionId}:${r.personId}`}>
										<label className="flex min-h-11 items-center gap-3 px-4 py-2 text-sm">
											<input
												type="checkbox"
												name="pick"
												value={`${r.planId}:${r.positionId}:${r.personId}`}
												defaultChecked
												className="size-5 accent-primary"
											/>
											<span className="w-32 shrink-0 text-muted-foreground">
												{r.positionName}
											</span>
											<span className="font-medium">{r.personName}</span>
										</label>
									</li>
								))}
							</ul>
						</section>
					))}
					<div className="flex flex-wrap items-center gap-3">
						<Button type="submit">
							Schedule {preview.rows.length}{" "}
							{preview.rows.length === 1 ? "person" : "people"}
						</Button>
						<Button asChild variant="outline">
							<Link href={back}>Cancel</Link>
						</Button>
						<p className="text-muted-foreground text-xs">
							Each person gets an email and app notification to accept or
							decline.
						</p>
					</div>
				</form>
			)}

			{preview.unfilled.length ? (
				<section className="flex flex-col gap-2 rounded-2xl border border-dashed p-4">
					<h2 className="font-semibold text-sm">Still open after this</h2>
					<ul className="flex flex-col gap-1 text-muted-foreground text-sm">
						{preview.unfilled.map((u) => (
							<li key={`${u.day}${u.planTitle}${u.positionName}`}>
								{dayTitle(u.day)} · {u.positionName}
								{u.count > 1 ? ` (${u.count})` : ""}
							</li>
						))}
					</ul>
					<p className="text-muted-foreground text-xs">
						No one on the team is free. Pick someone by hand in the matrix.
					</p>
				</section>
			) : null}
		</main>
	);
}
