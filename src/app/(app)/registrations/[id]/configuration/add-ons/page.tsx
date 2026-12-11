// Configuration → Add-on options (docs/07 § 57): extras people pick for
// each attendee (a T-shirt, a bus seat), each with a price and an optional
// limit. People who took one keep the price they saw.

import { ArrowDown, ArrowUp } from "lucide-react";
import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { AddOnForm } from "@/modules/registrations/components/money-forms";
import {
	moveAddOnFormAction,
	removeAddOnFormAction,
} from "@/modules/registrations/money-actions";
import { getMoneyConfig } from "@/modules/registrations/money-queries";
import { formatCost } from "@/modules/registrations/rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Add-on options · Registration" };

const dollars = (c: number | null) =>
	c ? (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2)) : "";

export default async function AddOnsPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const { addOns } = await getMoneyConfig(user, id);
	return (
		<>
			<div>
				<h2 className="font-bold font-heading text-xl">Add-on options</h2>
				<p className="text-muted-foreground text-sm">
					Extras people can pick for each person they register — like a camp
					T-shirt or a bus seat. Set a limit if there are only so many.
				</p>
			</div>
			{addOns.length ? (
				<ol className="flex flex-col gap-3">
					{addOns.map((a, i) => (
						<li
							key={a.id}
							className="rounded-3xl border border-border bg-card p-4"
						>
							<div className="flex items-start justify-between gap-3">
								<div className="min-w-0">
									<p className="font-bold font-heading">{a.name}</p>
									<p className="text-muted-foreground text-sm">
										{formatCost(a.priceCents)} ·{" "}
										{a.capacity === null
											? `${a.taken} taken · no limit`
											: `${a.taken} of ${a.capacity} taken`}
									</p>
									{a.description ? (
										<p className="mt-1 text-sm">{a.description}</p>
									) : null}
								</div>
								<div className="flex shrink-0 gap-1">
									{(["up", "down"] as const).map((dir) =>
										(dir === "up" ? i > 0 : i < addOns.length - 1) ? (
											<form key={dir} action={moveAddOnFormAction}>
												<input type="hidden" name="id" value={a.id} />
												<input type="hidden" name="registrationId" value={id} />
												<input type="hidden" name="direction" value={dir} />
												<Button
													type="submit"
													variant="ghost"
													size="icon"
													aria-label={`Move ${a.name} ${dir}`}
												>
													{dir === "up" ? (
														<ArrowUp className="size-4" />
													) : (
														<ArrowDown className="size-4" />
													)}
												</Button>
											</form>
										) : null,
									)}
								</div>
							</div>
							<details className="mt-2">
								<summary className="cursor-pointer text-hc-accent text-sm">
									Edit
								</summary>
								<div className="mt-3 flex flex-col gap-3">
									<AddOnForm
										registrationId={id}
										initial={{
											id: a.id,
											name: a.name,
											description: a.description ?? "",
											price: dollars(a.priceCents),
											capacity: a.capacity ? String(a.capacity) : "",
										}}
									/>
									<form action={removeAddOnFormAction}>
										<input type="hidden" name="id" value={a.id} />
										<input type="hidden" name="registrationId" value={id} />
										<Button
											type="submit"
											variant="ghost"
											className="text-destructive"
										>
											Remove {a.name}
										</Button>
									</form>
									{a.taken ? (
										<p className="text-muted-foreground text-xs">
											People who already picked it keep it if you remove it.
										</p>
									) : null}
								</div>
							</details>
						</li>
					))}
				</ol>
			) : null}
			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
				<h3 className="font-bold font-heading">Add an add-on</h3>
				<AddOnForm registrationId={id} />
			</section>
		</>
	);
}
