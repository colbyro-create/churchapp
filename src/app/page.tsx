import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";

// Every authed page is per-user — skip static prerendering at build time.
export const dynamic = "force-dynamic";

export default async function HomePage() {
	const user = await getCurrentUser();

	return (
		<main className="mx-auto flex min-h-screen max-w-2xl flex-col items-start gap-6 p-8">
			<div>
				<h1 className="font-semibold text-3xl tracking-tight">Church App</h1>
				<p className="mt-2 text-muted-foreground text-sm">
					Phase 0 — bootstrap. Signed in via dev auth stub. Change{" "}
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

			<Button type="button">shadcn button smoke test</Button>
		</main>
	);
}
