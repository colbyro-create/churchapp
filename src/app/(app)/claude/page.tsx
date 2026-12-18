// Connect Claude (docs/07 § 105): the connector address and the steps to
// add it in the Claude app. Admins + staff (assistant.connect).

import { Sparkles } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { isOAuthServerOn, MCP_PATH } from "@/modules/assistant/auth";
import { CopyText } from "@/modules/assistant/components/copy-text";

export const metadata: Metadata = { title: "Connect Claude" };
export const dynamic = "force-dynamic";

const card = "flex flex-col gap-3 rounded-3xl border border-border bg-card p-5";
const steps = "flex list-decimal flex-col gap-2 pl-5 text-base";

async function siteOrigin(): Promise<string> {
	const h = await headers();
	const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
	const proto =
		h.get("x-forwarded-proto") ??
		(host.startsWith("localhost") ? "http" : "https");
	return `${proto}://${host}`;
}

export default async function ConnectClaudePage() {
	const user = await getCurrentUser();
	if (!can(user, "assistant.connect")) notFound();
	const url = `${await siteOrigin()}${MCP_PATH}`;
	const ready = await isOAuthServerOn();
	const isAdmin = user.role === "admin";

	return (
		<main className="flex w-full flex-col gap-5">
			<h1 className="flex items-center gap-3 font-heading font-semibold text-3xl">
				<Sparkles className="size-7 text-hc-accent" aria-hidden /> Connect
				Claude
			</h1>
			<p className="max-w-3xl text-lg text-muted-foreground">
				Ask Claude to do leader-app jobs for you in plain words. It acts as you,
				with your own permissions.
			</p>

			<div className="grid gap-5 lg:grid-cols-2">
				<section className={card}>
					<h2 className="font-heading font-semibold text-xl">
						Add it in the Claude app
					</h2>
					<ol className={steps}>
						<li>
							Open Claude (app or claude.ai) → <b>Settings</b> →{" "}
							<b>Connectors</b>.
						</li>
						<li>
							Tap <b>Add custom connector</b>. Name it <b>Heart City</b>.
						</li>
						<li>Paste this address and tap Add:</li>
					</ol>
					<CopyText value={url} />
					<ol className={steps} start={4}>
						<li>
							Tap <b>Connect</b>. Sign in with your Heart City account if asked,
							then tap <b>Allow</b>.
						</li>
						<li>
							In a chat, turn on <b>Heart City</b> from the tools menu and ask
							away.
						</li>
					</ol>
				</section>

				<section className={card}>
					<h2 className="font-heading font-semibold text-xl">Try asking</h2>
					<ul className="flex flex-col gap-2 text-base">
						<li>
							“Put a men’s breakfast on the church calendar Saturday 8–9:30 in
							the Fellowship Hall.”
						</li>
						<li>“Who hasn’t accepted for Sunday? Send them a reminder.”</li>
						<li>
							“Email the Serve Team list that rehearsal moves to 6:30 Thursday.”
						</li>
						<li>“What prayer requests came in this week?”</li>
						<li>
							“Add Jordan Lee to the New guest welcome workflow and note that
							they asked about baptism.”
						</li>
					</ul>
				</section>

				<section className={card}>
					<h2 className="font-heading font-semibold text-xl">
						What it can and can’t do
					</h2>
					<ul className="flex list-disc flex-col gap-1.5 pl-5 text-base">
						<li>
							Look up people, the calendar, services, sign-ups, prayer requests
							and tasks.
						</li>
						<li>Add, move and cancel calendar events and book rooms.</li>
						<li>
							Email a saved list — it always shows you the email and how many
							people get it, and only sends after you say yes.
						</li>
						<li>Remind and schedule volunteers.</li>
						<li>Add follow-up tasks and notes.</li>
						<li>List groups and add new groups with their details.</li>
						<li>
							<b>Never</b>: children (18 and under), medical notes, exports,
							roles or settings.
						</li>
						<li>Everything it does is in the audit log under your name.</li>
					</ul>
				</section>

				<section className={card}>
					<h2 className="font-heading font-semibold text-xl">
						One-time setup {ready ? "✅" : ""}
					</h2>
					{ready ? (
						<p className="text-base">
							Supabase sign-in for Claude is switched on. Nothing else to do.
						</p>
					) : (
						<>
							<p className="text-base">
								{isAdmin
									? "Before anyone can connect, switch on Claude sign-in in Supabase (about 2 minutes):"
									: "An admin needs to switch on Claude sign-in in Supabase first."}
							</p>
							{isAdmin ? (
								<ol className={steps}>
									<li>
										Open <b>supabase.com</b> → your Heart City project →{" "}
										<b>Authentication</b> → <b>OAuth Server</b>.
									</li>
									<li>
										Turn on <b>Enable the OAuth server</b>.
									</li>
									<li>
										Set <b>Authorization path</b> to{" "}
										<code className="rounded bg-foreground/10 px-1">
											/oauth/consent
										</code>{" "}
										and the site URL to the leader app’s address.
									</li>
									<li>
										Turn on <b>Allow dynamic client registration</b>, then{" "}
										<b>Save</b>.
									</li>
									<li>Come back here: this card shows ✅ when it’s on.</li>
								</ol>
							) : null}
						</>
					)}
				</section>
			</div>
		</main>
	);
}
