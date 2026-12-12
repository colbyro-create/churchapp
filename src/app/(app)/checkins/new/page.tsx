import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { createCheckinEventFormAction } from "@/modules/attendance/actions";
import { EventForm } from "@/modules/attendance/components/event-form";
import { checkinEventChoices } from "@/modules/attendance/queries";
import { Msg } from "@/modules/service-planning/components/plan-ui";

export const metadata: Metadata = { title: "Add event" };
export const dynamic = "force-dynamic";

export default async function NewCheckinEventPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "attendance.manage")) notFound();
	const [sp, choices] = await Promise.all([
		searchParams,
		checkinEventChoices(user),
	]);
	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-4">
			<Link
				href="/checkins"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Check-ins
			</Link>
			<h1 className="font-extrabold font-heading text-2xl tracking-tight">
				Add an event to count
			</h1>
			<Msg msg={sp.msg} />
			<section className="rounded-2xl border bg-card p-4 sm:p-5">
				<EventForm
					action={createCheckinEventFormAction}
					values={{
						name: "",
						description: null,
						serviceTypeId: null,
						calendarEventId: null,
						defaultTime: null,
					}}
					choices={choices}
					submitLabel="Add event"
				/>
			</section>
		</main>
	);
}
