// Enter or fix the numbers for one date (docs/07 § 68).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { deleteSessionFormAction } from "@/modules/attendance/actions";
import { CountForm } from "@/modules/attendance/components/count-form";
import { getCountScreen } from "@/modules/attendance/queries";
import { getChurchPlace } from "@/modules/calendar/queries";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const metadata: Metadata = { title: "Count" };
export const dynamic = "force-dynamic";

export default async function CountSessionPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string; key: string }>;
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const [{ id, key }, sp] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	const screen = await getCountScreen(user, id, key).catch(() => null);
	if (!screen) notFound();
	const { timezone } = await getChurchPlace();
	return (
		<div className="flex max-w-xl flex-col gap-4">
			<Link
				href={`/checkins/${id}`}
				className="text-muted-foreground text-sm hover:underline"
			>
				← All dates
			</Link>
			<div>
				<h2 className="font-bold font-heading text-xl">
					{formatInCampusTz(screen.startsAt, timezone, "long")}
				</h2>
				{screen.title ? (
					<p className="text-muted-foreground text-sm">{screen.title}</p>
				) : null}
				{screen.updatedAt ? (
					<p className="text-muted-foreground text-xs">
						Last saved{" "}
						{formatInCampusTz(screen.updatedAt, timezone, "datetime")}
						{screen.updatedBy ? ` by ${screen.updatedBy}` : ""}
					</p>
				) : null}
			</div>
			<Done msg={sp.done} />
			<Msg msg={sp.msg} />
			<CountForm
				eventId={id}
				sessionKey={key}
				categories={screen.categories}
				note={screen.note}
				app="leader"
			/>
			{screen.canManage && screen.sessionId ? (
				<form action={deleteSessionFormAction} className="border-t pt-4">
					<input type="hidden" name="id" value={screen.sessionId} />
					<input type="hidden" name="eventId" value={id} />
					<ConfirmSubmit
						message="Remove every number for this date? This can't be undone."
						className="text-destructive text-sm hover:underline"
					>
						Remove this date's numbers
					</ConfirmSubmit>
				</form>
			) : null}
		</div>
	);
}
