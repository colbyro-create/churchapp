// Leader app — start a week's kids lesson (docs/07 § 139).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { createKidsWeekFormAction } from "@/modules/kids/actions";
import { listKidsWeeksForLeaders } from "@/modules/kids/queries";
import { addWeeks, sundayOf } from "@/modules/kids/rules";

export const metadata: Metadata = { title: "Add a week" };
export const dynamic = "force-dynamic";

export default async function NewKidsWeekPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "kids.manage")) notFound();
	const { msg } = await searchParams;
	const { today, weeks } = await listKidsWeeksForLeaders(user);
	// First Sunday from this week on that has no lesson yet.
	const taken = new Set(weeks.map((w) => w.weekOf));
	let suggested = sundayOf(today) ?? today;
	for (let i = 0; i < 104 && taken.has(suggested); i++) {
		suggested = addWeeks(suggested, 1);
	}
	return (
		<main className="flex w-full max-w-2xl flex-col gap-5">
			<PageHeader
				back={{ href: "/kids", label: "Kids lessons" }}
				title="Add a week"
				description="Pick any day in the week; it starts on that Sunday. You'll add notes, files and videos next."
			/>
			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}
			<form
				action={createKidsWeekFormAction}
				className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-5"
			>
				<label htmlFor="kids-weekOf" className="flex flex-col gap-1.5">
					<span className="font-semibold">Week of (Sunday)</span>
					<Input
						id="kids-weekOf"
						type="date"
						name="weekOf"
						required
						defaultValue={suggested}
						className="max-w-xs"
					/>
				</label>
				<label htmlFor="kids-title" className="flex flex-col gap-1.5">
					<span className="font-semibold">Lesson title</span>
					<Input
						id="kids-title"
						name="title"
						required
						maxLength={120}
						placeholder="e.g. Jesus Feeds 5,000"
					/>
				</label>
				<div>
					<Button type="submit">Add week</Button>
				</div>
			</form>
		</main>
	);
}
