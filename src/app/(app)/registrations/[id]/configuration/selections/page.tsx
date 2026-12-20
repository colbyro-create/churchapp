// Configuration → Selection types (docs/07 § 56): the kinds of spot people
// pick — e.g. Student $150 (40 spots) and Leader $75 (8 spots). Each has a
// price and its own limit; the registration's overall limit still applies.

import { ArrowDown, ArrowUp } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import {
	moveSelectionTypeFormAction,
	removeSelectionTypeFormAction,
} from "@/modules/registrations/actions";
import { SelectionTypeForm } from "@/modules/registrations/components/config-forms";
import { limitValue } from "@/modules/registrations/options-rules";
import { getRegistrationConfig } from "@/modules/registrations/queries";
import { formatCost } from "@/modules/registrations/rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Selection types · Registration" };

const money = (c: number | null) =>
	c ? (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2)) : "";

export default async function SelectionTypesPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const r = await getRegistrationConfig(user, id);
	if (!r) notFound();
	const list = r.selections;

	return (
		<>
			<div>
				<h3 className="font-bold font-heading text-lg">Ticket types</h3>
				<p className="text-muted-foreground text-sm">
					Let people pick what they're registering as — like Student and Leader
					for camp — each with its own price and number of spots. Without any,
					everyone registers as one kind
					{r.costCents ? ` at ${formatCost(r.costCents)}` : ""}.
				</p>
			</div>

			{list.length ? (
				<ol className="flex flex-col gap-3">
					{list.map((t, i) => (
						<li
							key={t.id}
							className="rounded-3xl border border-border bg-card p-4"
						>
							<div className="flex items-start justify-between gap-3">
								<div className="min-w-0">
									<p className="font-bold font-heading">
										{t.name}
										{t.leadersOnly ? (
											<span className="ml-2 rounded-full bg-muted px-2 py-0.5 font-normal font-sans text-muted-foreground text-xs">
												Leaders only
											</span>
										) : null}
										{t.limitsText ? (
											<span className="ml-2 rounded-full bg-hc-teal/15 px-2 py-0.5 font-normal font-sans text-hc-accent text-xs">
												{t.limitsText}
											</span>
										) : null}
									</p>
									<p className="text-muted-foreground text-sm">
										{formatCost(t.priceCents)} ·{" "}
										{t.capacity === null
											? `${t.confirmed} signed up · no limit`
											: `${t.confirmed} of ${t.capacity} spots taken`}
									</p>
									{t.description ? (
										<p className="mt-1 text-sm">{t.description}</p>
									) : null}
								</div>
								<div className="flex shrink-0 gap-1">
									{i > 0 ? (
										<form action={moveSelectionTypeFormAction}>
											<input type="hidden" name="id" value={t.id} />
											<input type="hidden" name="direction" value="up" />
											<Button
												type="submit"
												variant="ghost"
												size="icon"
												aria-label={`Move ${t.name} up`}
											>
												<ArrowUp className="size-4" />
											</Button>
										</form>
									) : null}
									{i < list.length - 1 ? (
										<form action={moveSelectionTypeFormAction}>
											<input type="hidden" name="id" value={t.id} />
											<input type="hidden" name="direction" value="down" />
											<Button
												type="submit"
												variant="ghost"
												size="icon"
												aria-label={`Move ${t.name} down`}
											>
												<ArrowDown className="size-4" />
											</Button>
										</form>
									) : null}
								</div>
							</div>
							<details className="mt-2">
								<summary className="cursor-pointer text-hc-accent text-sm">
									Edit
								</summary>
								<div className="mt-3 flex flex-col gap-3">
									<SelectionTypeForm
										initial={{
											id: t.id,
											name: t.name,
											description: t.description ?? "",
											price: money(t.priceCents),
											capacity: t.capacity ? String(t.capacity) : "",
											leadersOnly: t.leadersOnly,
											minAge: limitValue(t.limits?.minAge ?? null, "age"),
											maxAge: limitValue(t.limits?.maxAge ?? null, "age"),
											minGrade: limitValue(t.limits?.minGrade ?? null, "grade"),
											maxGrade: limitValue(t.limits?.maxGrade ?? null, "grade"),
										}}
									/>
									<form action={removeSelectionTypeFormAction}>
										<input type="hidden" name="id" value={t.id} />
										<Button
											type="submit"
											variant="ghost"
											className="text-destructive"
										>
											Remove {t.name}
										</Button>
									</form>
									{t.confirmed ? (
										<p className="text-muted-foreground text-xs">
											People already signed up as {t.name} keep it if you remove
											it.
										</p>
									) : null}
								</div>
							</details>
						</li>
					))}
				</ol>
			) : null}

			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
				<h3 className="font-bold font-heading">Add a ticket type</h3>
				<SelectionTypeForm registrationId={r.id} />
			</section>
		</>
	);
}
