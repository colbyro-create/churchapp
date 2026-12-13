// Congregation app — Giving (docs/07 § 33–35, § 82). "Give now" opens the
// church's Planning Center (Church Center) giving form in a window over the
// app — Church Center's own modal script — so givers never leave. Card and
// bank details go straight to Planning Center; we never see or store them.
// Quick picks open the form on one fund. History, statements and recurring
// gifts live in Church Center too (sign in there with phone or email).
// A QR code + share button let people pass the giving link on.

import {
	ArrowRight,
	FileText,
	HandCoins,
	History,
	Lock,
	QrCode,
	Repeat,
	Share2,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import Script from "next/script";
import {
	CHURCH_CENTER_MODAL_SCRIPT,
	churchGivingUrl,
	fundGivingUrl,
	GIVING_FUNDS,
	isChurchCenter,
} from "@/lib/giving";
import { ShareButton } from "@/modules/congregation/components/share-button";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Giving" };

/** A link that opens in Church Center's in-app window (new tab without it). */
function GiveLink({
	href,
	modal,
	className,
	children,
}: {
	href: string;
	modal: boolean;
	className: string;
	children: React.ReactNode;
}) {
	return (
		<a
			href={href}
			target="_blank"
			rel="noopener noreferrer"
			data-open-in-church-center-modal={modal ? "true" : undefined}
			className={className}
		>
			{children}
		</a>
	);
}

export default function MyGivingPage() {
	const url = churchGivingUrl();
	const modal = isChurchCenter(url);
	return (
		<main className="flex flex-col gap-7">
			{modal ? (
				<Script src={CHURCH_CENTER_MODAL_SCRIPT} strategy="afterInteractive" />
			) : null}
			<header>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Giving
				</h1>
				<p className="text-muted-foreground text-sm">
					Thank you for your generosity.
				</p>
			</header>

			<section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-hc-coral to-hc-sun p-6 text-hc-deep shadow-xl">
				<HandCoins
					aria-hidden="true"
					className="-right-6 -bottom-6 absolute size-40 text-white/25"
				/>
				<p className="font-serif text-lg italic">
					&ldquo;God loves a cheerful giver.&rdquo;
				</p>
				<p className="font-semibold text-hc-deep/70 text-xs">
					2 Corinthians 9:7
				</p>
				<h2 className="mt-5 max-w-xs font-extrabold font-heading text-2xl leading-tight">
					Your gift goes to work right here in Angleton and beyond.
				</h2>
				<GiveLink
					href={url}
					modal={modal}
					className="relative mt-5 flex h-14 items-center justify-center gap-2 rounded-2xl bg-hc-deep font-bold font-heading text-lg text-white shadow-lg transition hover:bg-hc-deep/90"
				>
					Give now
					<ArrowRight className="size-5" aria-hidden="true" />
				</GiveLink>
			</section>

			<p className="-mt-3 flex items-center gap-2 text-muted-foreground text-xs">
				<Lock className="size-3.5 shrink-0" aria-hidden="true" />
				Secure giving through Planning Center. Card and bank details go straight
				to them — never stored in this app. You can choose to cover the card fee
				so the church gets your whole gift.
			</p>

			{modal ? (
				<section className="flex flex-col gap-3">
					<h2 className="font-extrabold font-heading text-lg tracking-tight">
						Give to
					</h2>
					<ul className="hc-card divide-y divide-border overflow-hidden">
						{GIVING_FUNDS.map((f) => (
							<li key={f.slug}>
								<GiveLink
									href={fundGivingUrl(url, f.slug)}
									modal
									className="flex min-h-16 items-center gap-3 p-4 transition hover:bg-muted/60"
								>
									<span className="min-w-0 flex-1">
										<span className="block font-bold font-heading">
											{f.name}
										</span>
										<span className="text-muted-foreground text-sm">
											{f.text}
										</span>
									</span>
									<ArrowRight
										className="size-5 shrink-0 text-hc-accent"
										aria-hidden="true"
									/>
								</GiveLink>
							</li>
						))}
					</ul>
				</section>
			) : null}

			<section className="flex flex-col gap-3">
				<h2 className="font-extrabold font-heading text-lg tracking-tight">
					Your giving
				</h2>
				<ul className="hc-card divide-y divide-border overflow-hidden">
					{[
						{
							icon: History,
							title: "Giving history",
							text: "Every gift you've made",
							chip: "bg-hc-teal text-white",
						},
						{
							icon: Repeat,
							title: "Recurring gifts",
							text: "Set up, change or stop regular giving",
							chip: "bg-hc-coral text-white",
						},
						{
							icon: FileText,
							title: "Year-end statements",
							text: "Your records for taxes",
							chip: "bg-hc-deep text-white",
						},
					].map((c) => (
						<li key={c.title}>
							<GiveLink
								href={url}
								modal={modal}
								className="flex items-center gap-3 p-4 transition hover:bg-muted/60"
							>
								<span
									className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${c.chip}`}
								>
									<c.icon className="size-5" aria-hidden="true" />
								</span>
								<span className="min-w-0 flex-1">
									<span className="block font-bold font-heading">
										{c.title}
									</span>
									<span className="text-muted-foreground text-sm">
										{c.text}
									</span>
								</span>
								<ArrowRight
									className="size-5 shrink-0 text-hc-accent"
									aria-hidden="true"
								/>
							</GiveLink>
						</li>
					))}
				</ul>
				<p className="text-muted-foreground text-xs">
					These open your Planning Center giving account — sign in there with
					your phone number or email the first time.
				</p>
			</section>

			<section className="flex flex-col gap-3">
				<h2 className="font-extrabold font-heading text-lg tracking-tight">
					Share giving
				</h2>
				<div className="grid grid-cols-2 gap-3">
					<Link
						href="/my/giving/qr"
						className="hc-card flex flex-col items-center gap-2 p-4 text-center font-bold font-heading"
					>
						<QrCode className="size-7 text-hc-accent" aria-hidden="true" />
						QR code
					</Link>
					<ShareButton
						text="Give to Heart City Church:"
						url={url}
						className="hc-card relative flex flex-col items-center gap-2 p-4 text-center font-bold font-heading"
					>
						<Share2 className="size-7 text-hc-accent" aria-hidden="true" />
						Share link
					</ShareButton>
				</div>
			</section>
		</main>
	);
}
