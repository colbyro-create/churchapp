// "Allow Claude to use the leader app?" (docs/07 § 105). Supabase Auth's
// OAuth server sends the browser here while Claude connects; the person
// must be signed in (the proxy sends them to sign-in and back).

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	authorizationIdSchema,
	getConsentRequest,
} from "@/modules/assistant/consent";
import { answerConsentFormAction } from "@/modules/assistant/consent-actions";
import { AuthShell } from "@/modules/auth/components/auth-shell";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Connect Claude" };

function Problem({ text }: { text: string }) {
	return (
		<div className="flex flex-col gap-3">
			<h1 className="font-semibold text-xl">Connect Claude</h1>
			<p className="text-muted-foreground">{text}</p>
		</div>
	);
}

export default async function ConsentPage({
	searchParams,
}: {
	searchParams: Promise<{ authorization_id?: string; error?: string }>;
}) {
	const user = await getCurrentUser();
	const params = await searchParams;
	const parsed = authorizationIdSchema.safeParse(params.authorization_id);
	if (!parsed.success) {
		return (
			<AuthShell>
				<Problem text="This link isn't complete. Start again from Claude: Settings → Connectors → Heart City → Connect." />
			</AuthShell>
		);
	}
	const id = parsed.data;
	const req = await getConsentRequest(id);
	if (req?.kind === "redirect") redirect(req.url);
	if (!req || req.authUserId !== user.authUserId) {
		return (
			<AuthShell>
				<Problem text="This request has expired or belongs to another account. Start again from Claude." />
			</AuthShell>
		);
	}
	const allowed = can(user, "assistant.connect");

	return (
		<AuthShell>
			<form action={answerConsentFormAction} className="flex flex-col gap-5">
				<input type="hidden" name="authorizationId" value={id} />
				<div className="flex flex-col gap-2">
					<h1 className="font-semibold text-xl">
						Let {req.clientName} use the leader app?
					</h1>
					<p className="text-muted-foreground">
						Signed in as {user.firstName} {user.lastName}.
					</p>
				</div>
				{params.error === "failed" ? (
					<p
						role="alert"
						className="rounded-xl bg-destructive/10 px-3.5 py-2.5 text-destructive text-sm"
					>
						That didn&rsquo;t go through. Try again.
					</p>
				) : null}
				{allowed ? (
					<>
						<div className="flex flex-col gap-2 text-sm">
							<p className="font-medium">It will be able to, as you:</p>
							<ul className="list-disc space-y-1 pl-5 text-muted-foreground">
								<li>
									look up people, the calendar, services, sign-ups and tasks
								</li>
								<li>add, move and cancel calendar events</li>
								<li>
									email a saved list, only after showing you the email and
									getting your yes
								</li>
								<li>remind and schedule volunteers</li>
								<li>add follow-up tasks and notes</li>
							</ul>
							<p className="font-medium">It can never:</p>
							<ul className="list-disc space-y-1 pl-5 text-muted-foreground">
								<li>see children (18 and under) or medical notes</li>
								<li>export people, change roles, or change settings</li>
							</ul>
							<p className="text-muted-foreground">
								You can disconnect any time in Claude. Everything it does is in
								the audit log.
							</p>
						</div>
						<div className="flex flex-col gap-3">
							<Button type="submit" name="decision" value="allow" size="lg">
								Allow
							</Button>
							<Button
								type="submit"
								name="decision"
								value="deny"
								variant="outline"
								size="lg"
							>
								Don&rsquo;t allow
							</Button>
						</div>
					</>
				) : (
					<>
						<p className="text-muted-foreground">
							Only admins and staff can connect Claude to the leader app.
						</p>
						<Button
							type="submit"
							name="decision"
							value="deny"
							variant="outline"
							size="lg"
						>
							Go back
						</Button>
					</>
				)}
			</form>
		</AuthShell>
	);
}
