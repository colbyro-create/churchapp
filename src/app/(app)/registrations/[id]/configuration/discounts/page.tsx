// Configuration → Discounts (docs/07 § 57): a code people type when they
// register (EARLYBIRD), or a discount with no code that staff apply by
// hand. Dollars or percent off, optional use limit and last day.

import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { DiscountForm } from "@/modules/registrations/components/money-forms";
import { removeDiscountFormAction } from "@/modules/registrations/money-actions";
import { getMoneyConfig } from "@/modules/registrations/money-queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Discounts · Registration" };

export default async function DiscountsPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const [{ discounts }, { timezone }] = await Promise.all([
		getMoneyConfig(user, id),
		getChurchPlace(),
	]);
	/** The last day a code works, as a church-local YYYY-MM-DD. */
	const lastDay = (d: Date) =>
		formatInCampusTz(
			new Date(d.getTime() - 1),
			timezone,
			"inputDatetimeLocal",
		).slice(0, 10);
	const lastDayLabel = (d: Date) =>
		formatInCampusTz(new Date(d.getTime() - 1), timezone, "date");
	return (
		<>
			<div>
				<h2 className="font-bold font-heading text-xl">Discounts</h2>
				<p className="text-muted-foreground text-sm">
					Give a code people type when they register, or leave the code blank
					for a discount only staff can apply (on the registration's page).
				</p>
			</div>
			{discounts.length ? (
				<ul className="flex flex-col gap-3">
					{discounts.map((d) => (
						<li
							key={d.id}
							className="rounded-3xl border border-border bg-card p-4"
						>
							<p className="font-bold font-heading">
								{d.name}{" "}
								<span className="font-normal font-sans text-muted-foreground text-sm">
									{d.label}
								</span>
							</p>
							<p className="text-muted-foreground text-sm">
								{d.code ? (
									<>
										Code{" "}
										<span className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">
											{d.code}
										</span>
									</>
								) : (
									"No code — staff apply it"
								)}{" "}
								· used {d.uses}
								{d.maxUses ? ` of ${d.maxUses}` : ""}
								{d.expiresAt
									? ` · works through ${lastDayLabel(d.expiresAt)}`
									: ""}
							</p>
							<details className="mt-2">
								<summary className="cursor-pointer text-hc-accent text-sm">
									Edit
								</summary>
								<div className="mt-3 flex flex-col gap-3">
									<DiscountForm
										registrationId={id}
										initial={{
											id: d.id,
											name: d.name,
											code: d.code ?? "",
											kind: d.kind,
											value:
												d.kind === "percent"
													? String(d.percent ?? "")
													: ((d.amountCents ?? 0) / 100).toFixed(
															(d.amountCents ?? 0) % 100 ? 2 : 0,
														),
											maxUses: d.maxUses ? String(d.maxUses) : "",
											expiresOn: d.expiresAt ? lastDay(d.expiresAt) : "",
										}}
									/>
									<p className="text-muted-foreground text-xs">
										Changing the amount changes it for registrations already
										using it.
									</p>
									<form action={removeDiscountFormAction}>
										<input type="hidden" name="id" value={d.id} />
										<input type="hidden" name="registrationId" value={id} />
										<Button
											type="submit"
											variant="ghost"
											className="text-destructive"
										>
											Turn off {d.name}
										</Button>
									</form>
								</div>
							</details>
						</li>
					))}
				</ul>
			) : null}
			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
				<h3 className="font-bold font-heading">Add a discount</h3>
				<DiscountForm registrationId={id} />
			</section>
		</>
	);
}
