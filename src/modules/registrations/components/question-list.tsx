// The questions for one scope (attendee / registration) with up/down,
// edit and remove (docs/07 §§ 31, 56). Server component.

import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { moveQuestionFormAction, removeQuestionFormAction } from "../actions";
import { QuestionForm } from "./settings-form";

const KIND_LABEL = {
	text: "Short answer",
	choice: "Pick one",
	yesno: "Yes / No",
} as const;

export function QuestionList(p: {
	registrationId: string;
	scope: "attendee" | "registration";
	questions: {
		id: string;
		label: string;
		kind: "text" | "choice" | "yesno";
		options: string[];
		required: boolean;
	}[];
}) {
	const qs = p.questions;
	return (
		<>
			{qs.length ? (
				<ol className="flex flex-col gap-2">
					{qs.map((q, i) => (
						<li
							key={q.id}
							className="rounded-3xl border border-border bg-card p-4"
						>
							<div className="flex items-start justify-between gap-2">
								<div className="min-w-0">
									<p className="font-medium">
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
									{i < qs.length - 1 ? (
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
								<summary className="cursor-pointer text-hc-accent text-sm">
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
			) : (
				<p className="rounded-2xl bg-muted p-4 text-muted-foreground text-sm">
					No questions yet.
				</p>
			)}
			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
				<h3 className="font-bold font-heading">Add a question</h3>
				<QuestionForm registrationId={p.registrationId} scope={p.scope} />
			</section>
		</>
	);
}
