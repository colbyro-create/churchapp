// Help & support (docs/07 § 140) — the support address the App Store asks for.

import type { Metadata } from "next";
import Link from "next/link";
import { CHURCH_INFO } from "@/modules/calendar/share/church";
import { LegalSection } from "../legal-ui";

export const metadata: Metadata = { title: "Help & support" };

const QUESTIONS: { q: string; a: React.ReactNode }[] = [
	{
		q: "How do I sign in?",
		a: "Type your email on the sign-in screen. We'll email you a link and a 6-digit code — tap the link or type the code. You can also set a password later under Profile.",
	},
	{
		q: "I didn't get the sign-in email.",
		a: "Check your junk or spam folder, and make sure the email address is spelled right. You can ask for a new email after a minute.",
	},
	{
		q: "How do I add my children?",
		a: "Open your Profile, then Family, then Add a child. Children's details are only seen by church staff and your own family.",
	},
	{
		q: "How do I turn notifications on or off?",
		a: "Open your Profile, then Notifications. You can also mute one group's chat from that group's page.",
	},
	{
		q: "I can't serve this Sunday.",
		a: "Open Serving, then My schedule, tap that Sunday and choose Can't serve. You can also add days off there.",
	},
	{
		q: "How do I give?",
		a: "Tap Giving, then Give now. Giving is handled securely by Planning Center.",
	},
	{
		q: "How do I delete my account?",
		a: (
			<>
				Open your Profile, then <strong>Delete my account</strong>. See our{" "}
				<Link className="font-semibold underline" href="/privacy">
					privacy policy
				</Link>{" "}
				for what is removed and what stays.
			</>
		),
	},
];

export default function SupportPage() {
	const email = CHURCH_INFO.email;
	return (
		<main className="flex flex-col gap-7">
			<header className="flex flex-col gap-2">
				<h1 className="font-extrabold font-heading text-3xl tracking-tight sm:text-4xl">
					Help & support
				</h1>
				<p className="text-lg">
					Need a hand with the Heart City app? We're happy to help.
				</p>
			</header>

			<section className="flex flex-col gap-2 rounded-2xl bg-muted p-5">
				<h2 className="font-bold font-heading text-xl">Contact the church</h2>
				<p className="text-base">
					Email{" "}
					<a className="font-semibold underline" href={`mailto:${email}`}>
						{email}
					</a>
				</p>
				<p className="text-base">
					Or find us at {CHURCH_INFO.address}, TX · {CHURCH_INFO.serviceTimes}
				</p>
			</section>

			<LegalSection title="Common questions">
				<dl className="flex flex-col gap-4">
					{QUESTIONS.map((item) => (
						<div key={item.q} className="flex flex-col gap-1">
							<dt className="font-semibold">{item.q}</dt>
							<dd className="text-muted-foreground">{item.a}</dd>
						</div>
					))}
				</dl>
			</LegalSection>
		</main>
	);
}
