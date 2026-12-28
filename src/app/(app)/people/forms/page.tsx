// Forms list (docs/07 § 135): every form in one table — name, status,
// responses, automations, last response, made on — with search, an
// Open / Private filter, a row menu and "New form" (always a blank start).

import { ChevronDown, MoreHorizontal, Plus, Search } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Menu } from "@/components/menu";
import { menuButtonPrimary, menuItem } from "@/components/menu-item";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VisibilityPill } from "@/components/visibility-choice";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	copyFormFormAction,
	createFormFormAction,
} from "@/modules/forms/actions";
import { listForms } from "@/modules/forms/queries";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";

const SHOW = [
	{ value: "all", label: "All" },
	{ value: "open", label: "Link only" },
	{ value: "private", label: "Private" },
] as const;

const day = new Intl.DateTimeFormat("en-US", {
	month: "short",
	day: "numeric",
	year: "numeric",
	timeZone: "America/Chicago",
});

export default async function FormsPage({
	searchParams,
}: {
	searchParams: Promise<{
		msg?: string;
		done?: string;
		q?: string;
		show?: string;
	}>;
}) {
	const user = await getCurrentUser();
	const manage = can(user, "forms.manage");
	const read = can(user, "forms.submissions");
	if (!manage && !read) notFound();
	const sp = await searchParams;
	const q = (sp.q ?? "").trim();
	const show = SHOW.some((s) => s.value === sp.show) ? sp.show : "all";
	const all = await listForms(user);
	const forms = all
		.filter((f) =>
			show === "open" ? f.isOpen : show === "private" ? !f.isOpen : true,
		)
		.filter((f) => !q || f.title.toLowerCase().includes(q.toLowerCase()));
	const showHref = (v: string) => {
		const p = new URLSearchParams();
		if (v !== "all") p.set("show", v);
		if (q) p.set("q", q);
		const s = p.toString();
		return s ? `/people/forms?${s}` : "/people/forms";
	};

	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/people", label: "People" }}
				title="Forms"
				description="Connect cards, baptism, serve interest — anything. Share the link anywhere; answers come in here and can start a workflow."
				actions={
					manage ? (
						<Menu
							label={
								<>
									<Plus className="size-5" aria-hidden /> New form
								</>
							}
							summaryClassName={`${menuButtonPrimary} inline-flex items-center gap-2`}
						>
							<form
								action={createFormFormAction}
								className="flex w-72 flex-col gap-3 p-2"
							>
								<label htmlFor="new-form-title" className="grid gap-1 text-sm">
									<span className="font-medium">Form name</span>
									<Input
										id="new-form-title"
										name="title"
										required
										maxLength={120}
										placeholder="e.g. Connect card"
										autoFocus
									/>
								</label>
								<p className="text-muted-foreground text-xs">
									Starts blank with first name, last name and email. You add the
									rest.
								</p>
								<Button type="submit">Create form</Button>
							</form>
						</Menu>
					) : null
				}
			/>
			<Msg msg={sp.msg} />
			<Done msg={sp.done} />

			<div className="flex flex-wrap items-center gap-2">
				<form
					action="/people/forms"
					className="relative min-w-0 flex-1 basis-64"
				>
					{show !== "all" ? (
						<input type="hidden" name="show" value={show} />
					) : null}
					<Search
						className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground"
						aria-hidden
					/>
					<Input
						name="q"
						defaultValue={q}
						placeholder="Search forms"
						aria-label="Search forms"
						className="pl-11"
					/>
				</form>
				<Menu
					label={
						<>
							{SHOW.find((s) => s.value === show)?.label ?? "All"}
							<ChevronDown className="size-4" aria-hidden />
						</>
					}
					summaryClassName="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-card px-4 font-medium"
				>
					{SHOW.map((s) => (
						<Link
							key={s.value}
							href={showHref(s.value)}
							className={menuItem}
							aria-current={s.value === show ? "true" : undefined}
						>
							{s.label}
						</Link>
					))}
				</Menu>
			</div>

			{forms.length === 0 ? (
				<p className="rounded-2xl border border-dashed p-8 text-center text-muted-foreground">
					{all.length === 0
						? "No forms yet. Tap New form to start one from scratch."
						: "No forms match."}
				</p>
			) : (
				<div className="overflow-x-auto rounded-2xl border border-border bg-card">
					<table className="w-full min-w-[720px] text-left text-sm">
						<thead className="border-border border-b text-muted-foreground">
							<tr>
								<th className="px-4 py-3 font-medium">Name</th>
								<th className="px-3 py-3 font-medium">Submissions</th>
								<th className="px-3 py-3 font-medium">Automations</th>
								<th className="px-3 py-3 font-medium">Last submission</th>
								<th className="px-3 py-3 font-medium">Created on</th>
								<th className="px-3 py-3">
									<span className="sr-only">Actions</span>
								</th>
							</tr>
						</thead>
						<tbody className="divide-y divide-border">
							{forms.map((f) => {
								const home = manage
									? `/people/forms/${f.id}`
									: `/people/forms/${f.id}/responses`;
								return (
									<tr key={f.id} className="hover:bg-muted/40">
										<td className="px-4 py-3">
											<Link
												href={home}
												className="font-semibold text-base hover:underline"
											>
												{f.title}
											</Link>
											<div className="mt-1 flex flex-wrap items-center gap-2">
												<VisibilityPill value={f.isOpen ? "link" : "private"} />
												{f.requireSignIn ? (
													<span className="text-muted-foreground text-xs">
														Sign-in needed
													</span>
												) : null}
											</div>
										</td>
										<td className="px-3 py-3 tabular-nums">
											{read ? (
												<Link
													href={`/people/forms/${f.id}/responses`}
													className="hover:underline"
												>
													{f.total}
												</Link>
											) : (
												f.total
											)}
											{f.fresh > 0 ? (
												<span className="ml-2 rounded-full bg-hc-coral px-2 py-0.5 font-medium text-white text-xs">
													{f.fresh} new
												</span>
											) : null}
										</td>
										<td className="px-3 py-3 tabular-nums">
											{manage ? (
												<Link
													href={`/people/forms/${f.id}/automations`}
													className="hover:underline"
												>
													{f.automations}
												</Link>
											) : (
												f.automations
											)}
										</td>
										<td className="whitespace-nowrap px-3 py-3">
											{f.lastSubmission ? day.format(f.lastSubmission) : "—"}
										</td>
										<td className="whitespace-nowrap px-3 py-3">
											{day.format(f.createdAt)}
										</td>
										<td className="px-3 py-3 text-right">
											<Menu
												label={
													<MoreHorizontal
														className="size-5"
														aria-label={`Actions for ${f.title}`}
													/>
												}
												summaryClassName="inline-flex size-11 items-center justify-center rounded-full hover:bg-muted"
											>
												{manage ? (
													<Link href={home} className={menuItem}>
														Edit questions
													</Link>
												) : null}
												{read ? (
													<Link
														href={`/people/forms/${f.id}/responses`}
														className={menuItem}
													>
														Submissions
													</Link>
												) : null}
												<Link
													href={`/forms/${f.id}`}
													target="_blank"
													className={menuItem}
												>
													View form
												</Link>
												{manage ? (
													<>
														<Link
															href={`/people/forms/${f.id}/settings`}
															className={menuItem}
														>
															Settings &amp; sharing
														</Link>
														<form action={copyFormFormAction}>
															<input type="hidden" name="id" value={f.id} />
															<button type="submit" className={menuItem}>
																Make a copy
															</button>
														</form>
													</>
												) : null}
											</Menu>
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			)}
		</main>
	);
}
