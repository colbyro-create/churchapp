// Privacy policy (docs/07 § 140) — the address Apple and Google ask for.
// Written in plain words for the congregation; the pastor reviews it.

import type { Metadata } from "next";
import Link from "next/link";
import { CHURCH_INFO } from "@/modules/calendar/share/church";
import { Bullets, LegalSection } from "../legal-ui";

export const metadata: Metadata = { title: "Privacy policy" };

/** Change this whenever the words below change. */
const UPDATED = "December 28, 2026";

export default function PrivacyPage() {
	const email = CHURCH_INFO.email;
	return (
		<main className="flex flex-col gap-7">
			<header className="flex flex-col gap-2">
				<h1 className="font-extrabold font-heading text-3xl tracking-tight sm:text-4xl">
					Privacy policy
				</h1>
				<p className="text-muted-foreground">Last updated {UPDATED}</p>
				<p className="text-lg">
					Heart City Church in Angleton, Texas runs the Heart City app (the
					members app and the leaders app). This page explains what we keep
					about you, who can see it, and how to remove it.
				</p>
			</header>

			<LegalSection title="The short version">
				<Bullets
					items={[
						"We use your information only to run church life: groups, serving, events, kids check-in and keeping in touch.",
						"We never sell it, never show ads, and don't use tracking or advertising tools.",
						"There is no member directory. Members see only their own details and their own family.",
						"Children's details are seen only by church admins and staff, their own family, and check-in volunteers while their family checks in.",
						"You can delete your account in the app at any time.",
					]}
				/>
			</LegalSection>

			<LegalSection title="What we keep">
				<Bullets
					items={[
						"Your account: email address, name and, if you set one, a password (stored only in scrambled form by our sign-in provider).",
						"Your church profile: name, birthday, phone, address, photo, membership status and anniversary, if you or the church office add them.",
						"Your family: the people in your household, including children you add.",
						"Kids check-in: when your children were checked in and picked up, the family security code, and any allergy or medical notes you give us so we can care for them.",
						"Church life: groups and serve teams you're part of, your serving schedule and days off, event sign-ups and answers to sign-up questions, and payments the church records by hand.",
						"Things you send: prayer requests, form answers, group chat messages, photos and reactions.",
						"Your phone, only if you turn on notifications: a code that lets us send alerts to that device.",
						"Daily visit counts for app pages (how many people opened a page each day). We don't record what each person views.",
					]}
				/>
				<p>
					We don't collect your location, contacts or anything from your phone
					beyond what you choose to give. The camera is used only when you
					choose to take a photo or scan a code.
				</p>
			</LegalSection>

			<LegalSection title="Who can see it">
				<Bullets
					items={[
						"You, and the grown-ups in your household for family details.",
						"Church admins and staff, who look after membership, kids and care.",
						"Ministry leaders, only for the part they lead (for example a group leader sees their group's members, a team leader sees their team's schedule).",
						"Private prayer requests go only to staff and the church's prayer partners. Alerts about them never include what you wrote.",
						"Allergy and medical notes are seen only by admins, staff, your own household, and the check-in station while your family is being checked in. Every view is logged.",
					]}
				/>
			</LegalSection>

			<LegalSection title="Services we use">
				<p>
					These companies help run the app and handle information only to do
					that job for us:
				</p>
				<Bullets
					items={[
						"Supabase: stores the app's information and handles sign-in.",
						"Vercel: runs the app's website.",
						"Resend: sends the church's emails.",
						"Planning Center Giving: handles online giving. Card and bank details go straight to Planning Center; we never see or store them.",
						"YouTube: plays sermon videos.",
						"Apple and Google: deliver app notifications to your phone.",
						"Claude by Anthropic: church staff may use this AI assistant to help with church admin, such as drafting emails or finding a volunteer. It can't see children's or medical information.",
					]}
				/>
			</LegalSection>

			<LegalSection title="Children">
				<p>
					The app is for adults. Children don't make their own accounts; a
					parent or guardian, or the church office, adds them to a family.
					Anyone 18 or under is protected: other members, volunteers and
					ministry leaders can't look them up.
				</p>
			</LegalSection>

			<LegalSection title="Emails and notifications">
				<p>
					Church emails have a "stop these emails" link at the bottom.
					Notifications can be turned off in the app under Profile, then
					Notifications, or in your phone's settings.
				</p>
			</LegalSection>

			<LegalSection title="Deleting your information">
				<p>
					In the members app, open your Profile, then{" "}
					<strong>Delete my account</strong>. That removes your sign-in and the
					things only you use (notifications, private prayer requests,
					settings). You can also choose to remove your church profile at the
					same time.
				</p>
				<p>
					To have anything else changed or removed, email{" "}
					<a className="font-semibold underline" href={`mailto:${email}`}>
						{email}
					</a>
					. Giving records are kept by Planning Center Giving so we can send tax
					statements.
				</p>
			</LegalSection>

			<LegalSection title="Keeping it safe">
				<p>
					Information is sent over secure connections, every change to sensitive
					records is logged, and staff accounts can be protected with two-step
					sign-in. No system is perfect; if something ever goes wrong we will
					tell the people affected.
				</p>
			</LegalSection>

			<LegalSection title="Questions">
				<p>
					Email{" "}
					<a className="font-semibold underline" href={`mailto:${email}`}>
						{email}
					</a>{" "}
					or visit us at {CHURCH_INFO.address}, TX. If this policy changes,
					we'll update the date at the top. See also{" "}
					<Link className="font-semibold underline" href="/support">
						Help & support
					</Link>
					.
				</p>
			</LegalSection>
		</main>
	);
}
