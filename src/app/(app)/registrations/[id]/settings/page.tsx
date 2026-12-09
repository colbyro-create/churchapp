import { ArrowDown, ArrowUp, CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	deleteRegistrationFormAction,
	moveQuestionFormAction,
	removeQuestionFormAction,
	setRegistrationClosedFormAction,
} from "@/modules/registrations/actions";
import {
	QuestionForm,
	SettingsForm,
} from "@/modules/registrations/components/settings-form";
import { getRegistrationSettings } from "@/modules/registrations/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign-up settings" };

const KIND_LABEL = {
	text: "Short answer",
	choice: "Pick one",
	yesno: "Yes / No",
} as const;

export default async function RegistrationSettingsPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ saved?: string; new?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "registration.manage")) notFound();
	const { id } = await params;
	const { saved, new: isNew } = await searchParams;
	const r = await getRegistrationSettings(user, id);
	if (!r) notFound();
	const { timezone } = await getChurchPlace();
	const local = (d: Date | null) =>
		d ? formatInCampusTz(d, timezone, "inputDatetimeLocal") : "";
	const cost = r.costCents
		? r.costCents % 100 === 0
			? String(r.costCents / 100)
			: (r.costCents / 100).toFixed(2)
		: "";

	return (
		<main className="mx-auto flex w-full max-w-xl flex-col gap-5">
			<Link
				href={`/calendar/events/${r.event.id}`}
				className="text-muted-foreground text-sm hover:underline"
			>
				← {r.event.name}
			</Link>
			<header className="flex flex-col gap-1">
				<h1 className="font-extrabold font-heading text-2xl">
					Sign-up settings
				</h1>
				<p className="text-muted-foreground text-sm">
					{r.event.name} ·{" "}
					{formatInCampusTz(r.event.startsAt, timezone, "datetime")}
				</p>
			</header>

			{isNew ? (
				<p className="rounded-2xl bg-hc-teal/15 p-3 text-sm">
					Sign-ups are on for this event. Set the details below, then share the
					sign-up page.
				</p>
			) : null}
			{saved ? (
				<p
					role="status"
					className="flex items-center gap-2 rounded-2xl bg-hc-teal/15 p-3 text-sm"
				>
					<CheckCircle2 className="size-4" aria-hidden="true" /> Saved.
				</p>
			) : null}
			{r.event.approvalStatus === "pending" ? (
				<p className="rounded-2xl bg-hc-sun p-3 text-hc-deep text-sm">
					This event is waiting for approval. Sign-ups open once it's approved.
				</p>
			) : null}

			<section className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-4">
				<SettingsForm
					initial={{
						id: r.id,
						capacity: r.capacity ? String(r.capacity) : "",
						waitlistEnabled: r.waitlistEnabled,
						opensAt: local(r.opensAt),
						closesAt: local(r.closesAt),
						mode: r.mode,
						cost,
						instructions: r.instructions ?? "",
					}}
				/>
			</section>

			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
				<h2 className="font-bold font-heading">Questions</h2>
				<p className="text-muted-foreground text-sm">
					Asked for each person who signs up — e.g. T-shirt size, or anything we
					should know. Please don't ask for medical details here.
				</p>
				{r.questions.length ? (
					<ol className="flex flex-col gap-2">
						{r.questions.map((q, i) => (
							<li key={q.id} className="rounded-2xl bg-muted/50 p-3">
								<div className="flex items-start justify-between gap-2">
									<div className="min-w-0">
										<p className="font-medium text-sm">
											{q.label}
											{q.required ? (
												<span className="text-destructive"> *</span>
											) : null}
										</p>
										<p className="text-muted-foreground text-xs">
											{KIND_LABEL[q.kind]}
											{q.kind === "choice" ? `: ${q.options.join(", ")}` : ""}
										</p>
									</div>
									<div className="flex shrink-0 gap-1">
										{i > 0 ? (
											<form action={moveQuestionFormAction}>
												<input type="hidden" name="id" value={q.id} />
												<input type="hidden" name="direction" value="up" />
												<Button
													type="submit"
													variant="ghost"
													size="icon"
													aria-label={`Move “${q.label}” up`}
												>
													<ArrowUp className="size-4" />
												</Button>
											</form>
										) : null}
										{i < r.questions.length - 1 ? (
											<form action={moveQuestionFormAction}>
												<input type="hidden" name="id" value={q.id} />
												<input type="hidden" name="direction" value="down" />
												<Button
													type="submit"
													variant="ghost"
													size="icon"
													aria-label={`Move “${q.label}” down`}
												>
													<ArrowDown className="size-4" />
												</Button>
											</form>
										) : null}
									</div>
								</div>
								<details className="mt-2">
									<summary className="cursor-pointer text-hc-teal-dark text-sm dark:text-hc-teal">
										Edit
									</summary>
									<div className="mt-2 flex flex-col gap-2">
										<QuestionForm
											initial={{
												id: q.id,
												label: q.label,
												kind: q.kind,
												options: q.options.join("\n"),
												required: q.required,
											}}
										/>
										<form action={removeQuestionFormAction}>
											<input type="hidden" name="id" value={q.id} />
											<Button
												type="submit"
												variant="ghost"
												className="text-destructive"
											>
												Remove question
											</Button>
										</form>
									</div>
								</details>
							</li>
						))}
					</ol>
				) : null}
				<div className="border-border border-t pt-3">
					<h3 className="mb-2 font-medium text-sm">Add a question</h3>
					<QuestionForm registrationId={r.id} />
				</div>
			</section>

			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
				<h2 className="font-bold font-heading">Open or close</h2>
				<p className="text-muted-foreground text-sm">
					{r.isClosed
						? "Sign-ups are closed by hand. Nobody new can sign up."
						: "Close sign-ups early if you have enough people."}
				</p>
				<div className="flex flex-wrap gap-2">
					<form action={setRegistrationClosedFormAction}>
						<input type="hidden" name="id" value={r.id} />
						<input
							type="hidden"
							name="isClosed"
							value={r.isClosed ? "false" : "true"}
						/>
						<Button type="submit" variant="outline">
							{r.isClosed ? "Reopen sign-ups" : "Close sign-ups"}
						</Button>
					</form>
					<Button asChild variant="outline">
						<Link href={`/registrations/${r.id}`}>See the sign-up page</Link>
					</Button>
					<Button asChild variant="outline">
						<Link href={`/registrations/${r.id}/roster`}>Who's coming</Link>
					</Button>
				</div>
				<details>
					<summary className="cursor-pointer text-destructive text-sm">
						Turn off sign-ups…
					</summary>
					<form
						action={deleteRegistrationFormAction}
						className="mt-2 flex flex-col gap-2"
					>
						<input type="hidden" name="id" value={r.id} />
						<p className="text-sm">
							The sign-up page goes away. If you turn sign-ups back on later,
							everyone who signed up is still there.
						</p>
						<Button
							type="submit"
							variant="outline"
							className="w-fit text-destructive"
						>
							Turn off sign-ups
						</Button>
					</form>
				</details>
			</section>
		</main>
	);
}
