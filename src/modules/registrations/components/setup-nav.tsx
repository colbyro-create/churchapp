"use client";

// The Set up checklist (docs/07 §§ 97, 114): six steps plus More options with a tick and what's
// set. On a phone it's one swipeable row; from iPad up, a list on the left.
// Under the current step's heading, small pills switch between the pages
// inside it (e.g. Tickets & prices → Spots & dates, Ticket types, …), and
// a "Next" button at the bottom moves on.

import { Check, ChevronRight, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
	type SetupStep,
	STEP_PAGES,
	type StepKey,
	stepForPath,
} from "../setup-rules";

function currentStep(pathname: string, base: string): StepKey {
	return stepForPath(
		pathname.startsWith(base) ? pathname.slice(base.length) : "",
	);
}

export function SetupNav({
	steps,
	more,
	base,
}: {
	steps: SetupStep[];
	/** "More options" (docs/07 § 114), shown after a gap. */
	more?: SetupStep;
	base: string;
}) {
	const pathname = usePathname();
	const cur = currentStep(pathname, base);
	const moreOn = cur === "more";
	return (
		<nav aria-label="Set up steps" className="flex flex-col gap-2 md:gap-4">
			<ol className="flex gap-2 overflow-x-auto pb-1 md:flex-col md:overflow-visible md:pb-0">
				{steps.map((s) => {
					const on = s.key === cur;
					return (
						<li key={s.key} className="shrink-0 md:shrink">
							<Link
								href={`${base}${s.path}`}
								aria-current={on ? "step" : undefined}
								className={`flex min-h-14 items-center gap-3 rounded-2xl px-3 py-2.5 ${
									on
										? "bg-hc-deep text-white dark:bg-hc-teal dark:text-hc-deep"
										: "border border-border bg-card hover:bg-muted"
								}`}
							>
								<span
									className={`flex size-8 shrink-0 items-center justify-center rounded-full font-bold font-heading text-sm ${
										s.done
											? "bg-hc-teal-dark text-white dark:bg-hc-teal dark:text-hc-deep"
											: on
												? "bg-white/20"
												: "bg-muted"
									}`}
								>
									{s.done ? (
										<Check className="size-4" aria-label="Done" />
									) : (
										s.n
									)}
								</span>
								<span className="flex min-w-0 flex-col">
									<span className="whitespace-nowrap font-semibold">
										{s.label}
									</span>
									<span
										className={`hidden truncate text-sm md:block ${on ? "opacity-80" : "text-muted-foreground"}`}
									>
										{s.summary}
									</span>
								</span>
							</Link>
						</li>
					);
				})}
			</ol>
			{more ? (
				<Link
					href={`${base}${more.path}`}
					aria-current={moreOn ? "step" : undefined}
					className={`flex min-h-14 items-center gap-3 rounded-2xl border-2 border-dashed px-3 py-2.5 ${
						moreOn
							? "border-transparent bg-hc-deep text-white dark:bg-hc-teal dark:text-hc-deep"
							: "border-border hover:bg-muted"
					}`}
				>
					<span
						className={`flex size-8 shrink-0 items-center justify-center rounded-full ${moreOn ? "bg-white/20" : "bg-muted"}`}
					>
						<SlidersHorizontal className="size-4" aria-hidden />
					</span>
					<span className="flex min-w-0 flex-col">
						<span className="whitespace-nowrap font-semibold">
							{more.label}
						</span>
						<span
							className={`truncate text-sm ${moreOn ? "opacity-80" : "text-muted-foreground"}`}
						>
							{more.summary}
						</span>
					</span>
				</Link>
			) : null}
		</nav>
	);
}

/** Heading + the pages inside this step, above the step's form. */
export function StepHeader({
	steps,
	more,
	base,
}: {
	steps: SetupStep[];
	more?: SetupStep;
	base: string;
}) {
	const pathname = usePathname();
	const cur = currentStep(pathname, base);
	const step = cur === "more" ? more : steps.find((s) => s.key === cur);
	if (!step) return null;
	const pages = STEP_PAGES[cur];
	return (
		<div className="flex flex-col gap-3">
			<p className="font-semibold text-hc-teal-dark text-sm dark:text-hc-teal">
				{cur === "more"
					? "Optional — only if this event needs it"
					: `Step ${step.n} of ${steps.length}`}
			</p>
			<h2 className="-mt-2 font-extrabold font-heading text-2xl">
				{step.label}
			</h2>
			{pages.length ? (
				<nav aria-label={`${step.label} pages`}>
					<ul className="flex flex-wrap gap-2">
						{pages.map((p) => {
							const href = `${base}${p.path}`;
							const on = pathname === href;
							return (
								<li key={p.path}>
									<Link
										href={href}
										aria-current={on ? "page" : undefined}
										className={`inline-flex h-11 items-center rounded-full px-4 font-semibold text-sm ${
											on
												? "bg-hc-teal-dark text-white dark:bg-hc-teal dark:text-hc-deep"
												: "border border-border bg-card hover:bg-muted"
										}`}
									>
										{p.label}
									</Link>
								</li>
							);
						})}
					</ul>
				</nav>
			) : null}
		</div>
	);
}

/** "Next: Questions" at the bottom of a step (not on Publish). */
export function StepNext({
	steps,
	base,
}: {
	steps: SetupStep[];
	base: string;
}) {
	const pathname = usePathname();
	const cur = currentStep(pathname, base);
	if (cur === "more") return null;
	const i = steps.findIndex((s) => s.key === cur);
	const next = steps[i + 1];
	if (!next) return null;
	return (
		<div className="flex justify-end border-border border-t pt-4">
			<Link
				href={`${base}${next.path}`}
				className="inline-flex h-12 items-center gap-1.5 rounded-full bg-hc-teal-dark px-6 font-semibold text-white hover:bg-hc-teal-dark/90 dark:bg-hc-teal dark:text-hc-deep"
			>
				Next: {next.label} <ChevronRight className="size-5" aria-hidden />
			</Link>
		</div>
	);
}
