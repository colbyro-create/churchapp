// "Stop these emails" (docs/07 § 67). No sign-in: the long random code in
// the link is the key. Covers everyone at that email address.
import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { emailSettingFormAction } from "@/modules/church-email/actions";
import { getEmailSetting } from "@/modules/church-email/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
	title: "Email settings",
	robots: { index: false },
};

export default async function EmailSettingsPage({
	params,
	searchParams,
}: {
	params: Promise<{ token: string }>;
	searchParams: Promise<{ done?: string }>;
}) {
	const [{ token }, { done }] = await Promise.all([params, searchParams]);
	const view = token.length >= 20 ? await getEmailSetting(token) : null;

	if (!view) {
		return (
			<main className="flex flex-col gap-3">
				<h1 className="font-bold font-heading text-2xl">Email settings</h1>
				<p className="text-muted-foreground">
					This link doesn't work anymore. Reply to any of our emails, or email
					info@heartcitychurch.net, and we'll take care of it.
				</p>
			</main>
		);
	}

	return (
		<main className="flex flex-col gap-4">
			<h1 className="font-bold font-heading text-2xl">Email settings</h1>
			{done === "stopped" ? (
				<p role="status" className="rounded-xl bg-muted p-3">
					Done — we won't send church emails to {view.maskedEmail} anymore.
				</p>
			) : done === "started" ? (
				<p role="status" className="rounded-xl bg-muted p-3">
					Welcome back — church emails to {view.maskedEmail} are on again.
				</p>
			) : done === "error" ? (
				<p role="alert" className="rounded-xl bg-destructive/10 p-3">
					Something went wrong. Please try again.
				</p>
			) : null}
			<p>
				{view.stopped
					? `Church emails to ${view.maskedEmail} are turned off.`
					: `Heart City Church sends ${view.maskedEmail} occasional emails: church news and birthday or anniversary wishes.`}
			</p>
			<p className="text-muted-foreground text-sm">
				Emails about things you signed up for (events, serving, forms) still
				come, so you don't miss what you asked for.
			</p>
			<form action={emailSettingFormAction}>
				<input type="hidden" name="token" value={token} />
				<input type="hidden" name="stop" value={view.stopped ? "0" : "1"} />
				<Button type="submit" variant={view.stopped ? "default" : "outline"}>
					{view.stopped ? "Turn church emails back on" : "Stop these emails"}
				</Button>
			</form>
		</main>
	);
}
