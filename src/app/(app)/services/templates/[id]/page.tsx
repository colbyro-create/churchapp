// A plan template (docs/07 § 59): its order of service and how many people
// each position needs. New plans made from it copy both.

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	areaCls,
	fieldCls,
	Msg,
} from "@/modules/service-planning/components/plan-ui";
import {
	ADD_KINDS,
	formatLength,
	KIND_LABEL,
	totalLength,
} from "@/modules/service-planning/plan-rules";
import {
	addTemplateItemFormAction,
	deleteTemplateFormAction,
	moveTemplateItemFormAction,
	removeTemplateItemFormAction,
	renameTemplateFormAction,
	setTemplateNeedsFormAction,
	updateTemplateItemFormAction,
} from "@/modules/service-planning/plans-actions";
import { getTemplate } from "@/modules/service-planning/plans-queries";

export const metadata: Metadata = { title: "Template" };
export const dynamic = "force-dynamic";

function KindSelect({ value, id }: { value?: string; id: string }) {
	return (
		<select
			id={id}
			name="itemType"
			defaultValue={value ?? "segment"}
			className={`${fieldCls} sm:w-28`}
			aria-label="Kind"
		>
			{ADD_KINDS.map((k) => (
				<option key={k.value} value={k.value}>
					{k.label}
				</option>
			))}
		</select>
	);
}

export default async function TemplatePage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string }>;
}) {
	const [{ id }, sp] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	const t = await getTemplate(user, id);
	if (!t) notFound();
	const canEdit = can(user, "serviceplan.update");
	const here = `/services/templates/${t.id}`;

	return (
		<main className="mx-auto flex w-full max-w-4xl flex-col gap-6">
			<div>
				<Link
					href={`/services/types/${t.serviceType.id}?tab=templates`}
					className="text-muted-foreground text-sm hover:underline"
				>
					← {t.serviceType.name}
				</Link>
				<h1 className="font-heading font-extrabold text-2xl tracking-tight">
					{t.name}
				</h1>
				<p className="text-muted-foreground text-sm">
					Template · total {formatLength(totalLength(t.items)) || "0:00"}
				</p>
			</div>
			<Msg msg={sp.msg} />

			<section className="flex flex-col gap-2" aria-labelledby="order-h">
				<h2 id="order-h" className="font-semibold text-lg">
					Order of service
				</h2>
				<div className="overflow-hidden rounded-2xl border bg-card">
					{t.items.length === 0 ? (
						<p className="p-4 text-muted-foreground text-sm">
							No items yet. Add the first one below.
						</p>
					) : (
						<ul className="divide-y">
							{t.items.map((i, n) => (
								<li
									key={i.id}
									className={i.itemType === "header" ? "bg-muted/60" : ""}
								>
									<details className="group">
										<summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
											<span className="w-12 shrink-0 text-right font-mono text-muted-foreground text-sm">
												{i.itemType === "header"
													? ""
													: formatLength(i.durationSeconds)}
											</span>
											<span
												className={`min-w-0 flex-1 truncate ${i.itemType === "header" ? "font-semibold text-sm uppercase tracking-wide" : i.itemType === "media" ? "italic" : "font-medium"}`}
											>
												{i.title}
											</span>
											{i.itemType !== "header" && i.itemType !== "segment" ? (
												<span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs">
													{KIND_LABEL[i.itemType]}
												</span>
											) : null}
											{canEdit ? (
												<span className="text-muted-foreground text-xs">
													Edit
												</span>
											) : null}
										</summary>
										{canEdit ? (
											<div className="flex flex-col gap-2 border-t bg-background p-3">
												<form
													action={updateTemplateItemFormAction}
													className="flex flex-col gap-2"
												>
													<input type="hidden" name="id" value={i.id} />
													<input type="hidden" name="back" value={here} />
													<div className="flex flex-col gap-2 sm:flex-row">
														<KindSelect id={`k-${i.id}`} value={i.itemType} />
														<input
															name="title"
															required
															maxLength={200}
															defaultValue={i.title}
															aria-label="Title"
															className={fieldCls}
														/>
														<input
															name="length"
															defaultValue={formatLength(i.durationSeconds)}
															placeholder="5:00"
															aria-label="Length"
															className={`${fieldCls} sm:w-24`}
														/>
													</div>
													<textarea
														name="notes"
														defaultValue={i.notes ?? ""}
														placeholder="Notes (optional)"
														aria-label="Notes"
														className={areaCls}
													/>
													<Button
														type="submit"
														size="sm"
														className="self-start"
													>
														Save
													</Button>
												</form>
												<div className="flex gap-2">
													{(["up", "down"] as const).map((dir) => (
														<form key={dir} action={moveTemplateItemFormAction}>
															<input type="hidden" name="id" value={i.id} />
															<input
																type="hidden"
																name="direction"
																value={dir}
															/>
															<input type="hidden" name="back" value={here} />
															<Button
																type="submit"
																size="sm"
																variant="outline"
																disabled={
																	dir === "up"
																		? n === 0
																		: n === t.items.length - 1
																}
																aria-label={
																	dir === "up" ? "Move up" : "Move down"
																}
															>
																{dir === "up" ? (
																	<ArrowUp className="size-4" />
																) : (
																	<ArrowDown className="size-4" />
																)}
															</Button>
														</form>
													))}
													<form
														action={removeTemplateItemFormAction}
														className="ml-auto"
													>
														<input type="hidden" name="id" value={i.id} />
														<input type="hidden" name="back" value={here} />
														<Button
															type="submit"
															size="sm"
															variant="outline"
															aria-label={`Remove ${i.title}`}
														>
															<Trash2 className="size-4" />
															Remove
														</Button>
													</form>
												</div>
											</div>
										) : null}
									</details>
								</li>
							))}
						</ul>
					)}
					{canEdit ? (
						<form
							action={addTemplateItemFormAction}
							className="flex flex-col gap-2 border-t bg-muted/30 p-3 sm:flex-row"
						>
							<input type="hidden" name="templateId" value={t.id} />
							<input type="hidden" name="back" value={here} />
							<KindSelect id="k-new" />
							<input
								name="title"
								required
								maxLength={200}
								placeholder="Add item…"
								aria-label="New item title"
								className={fieldCls}
							/>
							<input
								name="length"
								placeholder="5:00"
								aria-label="Length"
								className={`${fieldCls} sm:w-24`}
							/>
							<Button type="submit" size="sm" className="h-9">
								Add
							</Button>
						</form>
					) : null}
				</div>
			</section>

			<section
				id="team"
				className="flex flex-col gap-2"
				aria-labelledby="team-h"
			>
				<h2 id="team-h" className="font-semibold text-lg">
					People needed
				</h2>
				<p className="text-muted-foreground text-sm">
					How many people each position needs. Use 0 for positions this service
					doesn't use.
				</p>
				<form
					action={setTemplateNeedsFormAction}
					className="flex flex-col gap-3"
				>
					<input type="hidden" name="templateId" value={t.id} />
					<input type="hidden" name="back" value={`${here}#team`} />
					<div className="grid gap-3 sm:grid-cols-2">
						{t.teams.map((team) => (
							<fieldset
								key={team.name}
								className="rounded-2xl border bg-card p-3"
							>
								<legend className="px-1 font-semibold text-sm">
									{team.name}
								</legend>
								<ul className="flex flex-col gap-1.5">
									{team.positions.map((p) => (
										<li key={p.id} className="flex items-center gap-2 text-sm">
											<label htmlFor={`need-${p.id}`} className="flex-1">
												{p.name}
											</label>
											<input
												id={`need-${p.id}`}
												name={`need:${p.id}`}
												type="number"
												min={0}
												max={50}
												defaultValue={p.needed}
												disabled={!canEdit}
												className={`${fieldCls.replace("w-full ", "")} w-20 shrink-0 text-right`}
											/>
										</li>
									))}
								</ul>
							</fieldset>
						))}
					</div>
					{t.teams.length === 0 ? (
						<p className="text-muted-foreground text-sm">
							No positions yet. Add them in{" "}
							<Link href="/services/teams" className="underline">
								Serve teams
							</Link>
							.
						</p>
					) : canEdit ? (
						<Button type="submit" className="self-start">
							Save numbers
						</Button>
					) : null}
				</form>
			</section>

			{canEdit ? (
				<section className="grid gap-3 sm:grid-cols-2">
					<form
						action={renameTemplateFormAction}
						className="flex flex-col gap-2 rounded-2xl border bg-card p-3"
					>
						<input type="hidden" name="id" value={t.id} />
						<input type="hidden" name="back" value={here} />
						<label htmlFor="tpl-name" className="font-medium text-sm">
							Template name
						</label>
						<input
							id="tpl-name"
							name="name"
							required
							maxLength={80}
							defaultValue={t.name}
							className={fieldCls}
						/>
						<textarea
							name="notes"
							defaultValue={t.notes ?? ""}
							placeholder="Notes for planners (optional)"
							aria-label="Notes"
							className={areaCls}
						/>
						<Button type="submit" size="sm" className="self-start">
							Save
						</Button>
					</form>
					<form
						action={deleteTemplateFormAction}
						className="flex flex-col gap-2 rounded-2xl border bg-card p-3 text-sm"
					>
						<input type="hidden" name="id" value={t.id} />
						<p className="font-medium">Delete template</p>
						<p className="text-muted-foreground">
							Plans already made from it stay as they are.
						</p>
						<Button
							type="submit"
							size="sm"
							variant="outline"
							className="self-start"
						>
							<Trash2 className="size-4" />
							Delete template
						</Button>
					</form>
				</section>
			) : null}
		</main>
	);
}
