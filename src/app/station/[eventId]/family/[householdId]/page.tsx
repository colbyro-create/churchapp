// Station: tick children, check rooms, check in (docs/07 § 69).
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getFamily } from "@/modules/attendance/checkin";
import { CheckinForm } from "@/modules/attendance/components/checkin-form";
import { Msg } from "@/modules/service-planning/components/plan-ui";

export default async function StationFamilyPage({
	params,
	searchParams,
}: {
	params: Promise<{ eventId: string; householdId: string }>;
	searchParams: Promise<{ msg?: string }>;
}) {
	const [{ eventId, householdId }, sp] = await Promise.all([
		params,
		searchParams,
	]);
	const user = await getCurrentUser();
	const family = await getFamily(user, eventId, householdId).catch(() => null);
	if (!family) notFound();
	return (
		<div className="flex flex-col gap-4">
			<BackLink href={`/station/${eventId}`}>Find another family</BackLink>
			<div>
				<h1 className="font-bold font-heading text-2xl">{family.name}</h1>
				{family.adults.length ? (
					<p className="text-muted-foreground">{family.adults.join(", ")}</p>
				) : null}
			</div>
			<Msg msg={sp.msg} />
			{family.children.length === 0 ? (
				<p className="rounded-2xl border bg-card p-5 text-muted-foreground">
					No children are on this family's record. Staff can add them in People,
					or use “New family” for first-time guests.
				</p>
			) : (
				<CheckinForm
					eventId={eventId}
					householdId={family.householdId}
					sessionKey={family.session.key}
					rooms={family.rooms.map((r) => ({
						id: r.id,
						name: r.name,
						ruleText: r.ruleText,
					}))}
					kids={family.children}
					stickers={family.style === "stickers"}
				/>
			)}
			{family.activeCode && family.session.sessionId ? (
				<Link
					href={`/station/${eventId}/tags/${family.session.sessionId}?code=${family.activeCode}`}
					className="text-center font-semibold text-hc-accent underline"
				>
					Show this family's tags again
				</Link>
			) : null}
		</div>
	);
}
