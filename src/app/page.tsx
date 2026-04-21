import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";

// Every authed page is per-user — skip static prerendering at build time.
export const dynamic = "force-dynamic";

export default async function HomePage() {
	const user = await getCurrentUser();

	return (
		<main className="mx-auto flex min-h-screen max-w-2xl flex-col items-start gap-6 p-8">
			<div>
				<h1 className="font-semibold text-3xl tracking-tight">Church App</h1>
				<p className="mt-2 text-muted-foreground text-sm">
					Signed in via dev auth stub. Change{" "}
					<code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
						DEV_AUTH_AS
					</code>{" "}
					in <code className="font-mono text-xs">.env.local</code> to switch
					roles.
				</p>
			</div>

			<div className="w-full rounded-lg border bg-card p-4 shadow-sm">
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

			<nav className="flex flex-col gap-2">
				<p className="text-muted-foreground text-xs uppercase tracking-wide">
					Navigation
				</p>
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
				{can(user, "serviceplan.create") ? (
					<Link
						href="/services/new"
						className="text-muted-foreground text-sm italic"
					>
						Create service (dead link until Phase 4)
					</Link>
				) : null}
			</nav>
		</main>
	);
}
