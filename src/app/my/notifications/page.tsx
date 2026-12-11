// Members app — the bell (docs/07 § 49): what's waiting on you (serving
// requests to answer, open spots on your teams) and app alerts for this
// phone.
import { BellRing, CheckCircle2, HandHeart } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { AssignmentList } from "@/modules/congregation/components/assignment-list";
import { Section } from "@/modules/congregation/components/ui";
import { NotificationsToggle } from "@/modules/notifications/components/notifications-toggle";
import { pushPublicKey } from "@/modules/notifications/config";
import { openSpotsFor } from "@/modules/scheduling/coverage";
import { listMyAssignments } from "@/modules/service-planning/assignments/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Notifications" };

export default async function MyNotificationsPage() {
	const user = await getCurrentUser();
	const [assignments, open] = await Promise.all([
		user.personId ? listMyAssignments(user) : [],
		user.personId ? openSpotsFor(user.personId) : Promise.resolve([]),
	]);
	const waiting = assignments.filter((a) => a.status === "unconfirmed");
	const key = pushPublicKey();
	return (
		<main className="flex flex-col gap-7">
			<h1 className="font-extrabold font-heading text-4xl tracking-tight">
				Notifications
			</h1>

			<Section title="Waiting on you">
				{waiting.length > 0 ? (
					<div className="hc-card p-4">
						<AssignmentList rows={waiting} />
					</div>
				) : (
					<p className="hc-card flex items-center gap-3 p-4 text-sm">
						<CheckCircle2
							className="size-5 shrink-0 text-hc-accent"
							aria-hidden="true"
						/>
						You&rsquo;re all caught up.
					</p>
				)}
			</Section>

			{open.length > 0 ? (
				<Link
					href="/my/serving/open"
					className="hc-card flex items-center gap-4 p-4 transition hover:bg-accent"
				>
					<span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-hc-coral text-white">
						<HandHeart className="size-6" aria-hidden="true" />
					</span>
					<span>
						<span className="block font-bold font-heading">
							{open.length === 1
								? "1 open spot on your team"
								: `${open.length} open spots on your teams`}
						</span>
						<span className="block text-muted-foreground text-sm">
							Tap to see them and take one.
						</span>
					</span>
				</Link>
			) : null}

			<Section title="App alerts">
				<div className="hc-card flex flex-col gap-3 p-4 text-sm">
					<p className="flex items-start gap-3">
						<BellRing
							className="mt-0.5 size-5 shrink-0 text-hc-accent"
							aria-hidden="true"
						/>
						<span>
							Get an alert on this phone when you&rsquo;re scheduled to serve,
							when someone posts in your groups or the prayer group, and for
							reminders.
						</span>
					</p>
					{key ? (
						<NotificationsToggle publicKey={key} />
					) : (
						<p className="text-muted-foreground">
							App alerts aren&rsquo;t turned on for the church yet.
						</p>
					)}
				</div>
			</Section>
		</main>
	);
}
