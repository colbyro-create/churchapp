import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { signOutAction } from "@/modules/auth/actions";
import { respondToAssignmentFormAction } from "@/modules/service-planning/assignments/actions";
import { listMyAssignments } from "@/modules/service-planning/assignments/queries";

// Every authed page is per-user — skip static prerendering at build time.
export const dynamic = "force-dynamic";

const ASSIGNMENT_STATUS_LABEL: Record<
	"unconfirmed" | "confirmed" | "declined",
	string
> = {
	unconfirmed: "Unconfirmed",
	confirmed: "Confirmed",
	declined: "Declined",
};

const ASSIGNMENT_STATUS_CLASS: Record<
	"unconfirmed" | "confirmed" | "declined",
	string
> = {
	unconfirmed: "bg-muted text-muted-foreground",
	confirmed:
		"bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
	declined: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
};

export default async function HomePage() {
	const user = await getCurrentUser();
	const myAssignments = await listMyAssignments(user);

	return (
		<main className="mx-auto flex min-h-screen max-w-2xl flex-col items-start gap-6 p-8">
			<div>
				<h1 className="font-bold text-3xl tracking-tight">
					Welcome{user.firstName ? `, ${user.firstName}` : ""}
				</h1>
				{user.authUserId ? null : (
					<p className="mt-2 text-muted-foreground text-sm">
						Signed in via dev auth stub. Change{" "}
						<code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
							DEV_AUTH_AS
						</code>{" "}
						in <code className="font-mono text-xs">.env.local</code> to switch
						roles.
					</p>
				)}
			</div>

			<div className="flex w-full items-start justify-between gap-4 rounded-lg border bg-card p-4 shadow-sm">
				<div>
					<p className="font-medium">
						{user.firstName} {user.lastName}
					</p>
					<p className="text-muted-foreground text-sm">{user.email}</p>
					<p className="mt-2 text-sm">
						Role:{" "}
						<span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
							{user.role}
						</span>
					</p>
				</div>
				{user.authUserId ? (
					<div className="flex flex-col items-end gap-2">
						<form action={signOutAction}>
							<Button type="submit" variant="outline" size="sm">
								Sign out
							</Button>
						</form>
						<Link
							href="/account/password"
							className="text-primary text-xs underline-offset-4 hover:underline"
						>
							Set or change password
						</Link>
					</div>
				) : (
					<span className="text-muted-foreground text-xs italic">
						dev stub — no sign-out
					</span>
				)}
			</div>

			{user.personId ? (
				<section className="flex w-full flex-col gap-3">
					<h2 className="font-medium text-muted-foreground text-sm uppercase tracking-wide">
						My upcoming assignments
					</h2>
					{myAssignments.length === 0 ? (
						<p className="rounded-md border border-dashed p-6 text-center text-muted-foreground text-sm">
							You have no upcoming assignments.
						</p>
					) : (
						<ul className="flex flex-col gap-1 rounded-lg border bg-card p-2 text-sm shadow-sm">
							{myAssignments.map((a) => (
								<li
									key={a.id}
									className="flex flex-wrap items-center gap-2 rounded-md px-2 py-2 hover:bg-muted/50"
								>
									<Link
										href={`/services/${a.plan.id}`}
										className="min-w-0 flex-1 truncate font-medium hover:underline"
									>
										{formatInCampusTz(
											a.plan.event.startsAt,
											a.plan.event.campus.timezone,
											"datetime",
										)}{" "}
										· {a.plan.title}
									</Link>
									<span className="shrink-0 text-muted-foreground text-xs">
										{a.teamPosition.name}
									</span>
									<span
										className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-xs ${ASSIGNMENT_STATUS_CLASS[a.status]}`}
									>
										{ASSIGNMENT_STATUS_LABEL[a.status]}
									</span>
									{a.status !== "confirmed" ? (
										<form action={respondToAssignmentFormAction}>
											<input type="hidden" name="assignmentId" value={a.id} />
											<input type="hidden" name="planId" value={a.plan.id} />
											<input type="hidden" name="response" value="confirmed" />
											<Button type="submit" variant="outline" size="sm">
												Confirm
											</Button>
										</form>
									) : null}
									{a.status !== "declined" ? (
										<form action={respondToAssignmentFormAction}>
											<input type="hidden" name="assignmentId" value={a.id} />
											<input type="hidden" name="planId" value={a.plan.id} />
											<input type="hidden" name="response" value="declined" />
											<Button type="submit" variant="outline" size="sm">
												Decline
											</Button>
										</form>
									) : null}
								</li>
							))}
						</ul>
					)}
				</section>
			) : null}

			<nav className="flex flex-col gap-2">
				<p className="text-muted-foreground text-xs uppercase tracking-wide">
					Navigation
				</p>
				{can(user, "serviceplan.read") && (
					<Link
						href="/services"
						className="text-sm underline underline-offset-4"
					>
						Services
					</Link>
				)}
				<Link href="/people" className="text-sm underline underline-offset-4">
					People directory
				</Link>
				{user.personId && (
					<Link
						href={`/people/${user.personId}`}
						className="text-sm underline underline-offset-4"
					>
						My profile
					</Link>
				)}
				{user.role === "admin" && (
					<Link href="/admin" className="text-sm underline underline-offset-4">
						Admin console
					</Link>
				)}
			</nav>
		</main>
	);
}
