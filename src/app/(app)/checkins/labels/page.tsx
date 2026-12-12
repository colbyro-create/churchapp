// Check-ins → Labels (docs/07 § 73): choose what the child name tag and the
// parent pick-up tag show (last name, room, event, date, allergies, a short
// message), with a preview at each label size. attendance.manage.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { CheckinsSubHeader } from "@/modules/attendance/components/sub-header";
import { ChildTag, ParentTag } from "@/modules/attendance/components/tag";
import {
	LABEL_STOCKS,
	type LabelSettings,
	printCss,
	stockFor,
} from "@/modules/attendance/label-rules";
import { saveLabelFormAction } from "@/modules/attendance/station-actions";
import { getLabels } from "@/modules/attendance/stations";
import {
	Done,
	fieldCls,
	Msg,
} from "@/modules/service-planning/components/plan-ui";

export const metadata: Metadata = { title: "Labels" };
export const dynamic = "force-dynamic";

const SAMPLE = {
	code: "K7QP",
	eventName: "Sunday Morning",
	day: "Sun, Dec 13",
	child: {
		firstName: "Ava",
		lastName: "Johnson",
		room: "Preschool",
		medical: "Peanut allergy — EpiPen in diaper bag",
	},
};

function Toggle({
	name,
	label,
	on,
}: {
	name: keyof LabelSettings;
	label: string;
	on: boolean;
}) {
	return (
		<label className="flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm">
			<input
				type="checkbox"
				name={name}
				defaultChecked={on}
				className="size-5 accent-[var(--color-hc-teal,#0197B2)]"
			/>
			{label}
		</label>
	);
}

export default async function LabelsPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string; size?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "attendance.manage")) notFound();
	const sp = await searchParams;
	const labels = await getLabels();
	const stock = stockFor(sp.size);

	const card = (kind: "child" | "parent") => {
		const s = labels[kind];
		return (
			<section className="flex min-w-0 flex-col gap-4 rounded-2xl border bg-card p-4 sm:p-5">
				<div>
					<h2 className="font-bold font-heading text-lg">
						{kind === "child" ? "Child name tag" : "Parent pick-up tag"}
					</h2>
					<p className="text-muted-foreground text-sm">
						{kind === "child"
							? "Goes on the child. The code matches the parent's tag."
							: "The grown-up keeps this to pick their kids up."}
					</p>
				</div>
				<div className="overflow-x-auto rounded-xl bg-muted/50 p-3">
					{kind === "child" ? (
						<ChildTag
							child={SAMPLE.child}
							code={SAMPLE.code}
							eventName={SAMPLE.eventName}
							day={SAMPLE.day}
							settings={s}
							stock={stock}
						/>
					) : (
						<ParentTag
							childNames={["Ava", "Eli"]}
							familyName="Johnson Household"
							code={SAMPLE.code}
							eventName={SAMPLE.eventName}
							day={SAMPLE.day}
							settings={s}
							stock={stock}
						/>
					)}
				</div>
				<form action={saveLabelFormAction} className="flex flex-col gap-3">
					<input type="hidden" name="kind" value={kind} />
					<div className="grid gap-2 sm:grid-cols-2">
						<Toggle
							name="showLastName"
							label={kind === "child" ? "Last name" : "Family name"}
							on={s.showLastName}
						/>
						{kind === "child" ? (
							<Toggle name="showRoom" label="Room" on={s.showRoom} />
						) : null}
						<Toggle name="showEvent" label="Event name" on={s.showEvent} />
						<Toggle name="showDate" label="Date" on={s.showDate} />
						{kind === "child" ? (
							<Toggle
								name="showAllergies"
								label="Allergies & medical notes"
								on={s.showAllergies}
							/>
						) : null}
					</div>
					{kind === "parent" ? (
						<>
							<input
								type="hidden"
								name="showRoom"
								value={s.showRoom ? "on" : ""}
							/>
							<input type="hidden" name="showAllergies" value="" />
						</>
					) : null}
					<label className="flex flex-col gap-1 text-sm">
						<span className="font-semibold">Short message (optional)</span>
						<input
							name="message"
							maxLength={60}
							defaultValue={s.message ?? ""}
							placeholder="e.g. Welcome to Heart City Kids!"
							className={fieldCls}
						/>
					</label>
					<Button type="submit" className="w-fit">
						Save
					</Button>
				</form>
			</section>
		);
	};

	return (
		<main className="mx-auto flex w-full max-w-5xl flex-col gap-5">
			<CheckinsSubHeader
				title="Labels"
				text="Choose what the name tags show. Every station uses these."
			/>
			<Done msg={sp.done} />
			<Msg msg={sp.msg} />
			{/* biome-ignore lint/security/noDangerouslySetInnerHtml: our own fixed CSS from label-rules */}
			<style dangerouslySetInnerHTML={{ __html: printCss(stock) }} />
			<nav
				aria-label="Preview size"
				className="flex flex-wrap items-center gap-2 text-sm"
			>
				<span className="text-muted-foreground">Preview size:</span>
				{LABEL_STOCKS.map((x) => (
					<Link
						key={x.value}
						href={`/checkins/labels?size=${x.value}`}
						aria-current={x.value === stock.value ? "true" : undefined}
						className={`rounded-full border px-3 py-1 ${
							x.value === stock.value
								? "border-hc-teal bg-hc-teal/15 font-semibold"
								: "hover:bg-muted"
						}`}
					>
						{x.label}
					</Link>
				))}
			</nav>
			<div className="grid gap-4 lg:grid-cols-2">
				{card("child")}
				{card("parent")}
			</div>
			<p className="text-muted-foreground text-sm">
				Allergies come from each child&rsquo;s profile (Allergies &amp;
				medical). Parents can add them in the members app under My family.
			</p>
		</main>
	);
}
