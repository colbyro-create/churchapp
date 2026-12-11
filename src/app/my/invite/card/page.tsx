// Members app — digital invite card (docs/07 § 50): a big QR code for the
// church website to show someone in person, with the Sunday details.

import { Clock, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { HcMark } from "@/components/brand/hc-mark";
import { CHURCH_INFO } from "@/modules/calendar/share/church";
import { inviteQr } from "@/modules/congregation/invite-qr";

export const metadata: Metadata = { title: "Invite card" };

const QUIET = 4;

export default function InviteCardPage() {
	const qr = inviteQr(`https://${CHURCH_INFO.website}`);
	const box = qr.size + QUIET * 2;
	return (
		<main className="flex flex-col gap-5">
			<Link
				href="/my/invite"
				className="font-semibold text-hc-accent text-sm hover:underline"
			>
				← Invite
			</Link>
			<section className="mx-auto flex w-full max-w-sm flex-col items-center gap-5 rounded-[2rem] bg-hc-deep p-6 text-center text-white shadow-xl">
				<HcMark className="h-9 w-auto text-hc-teal" title="" />
				<p className="font-extrabold font-heading text-2xl leading-tight">
					You&rsquo;re invited to
					<br />
					Heart City Church
				</p>
				<svg
					viewBox={`0 0 ${box} ${box}`}
					className="aspect-square w-full max-w-[17rem] rounded-2xl bg-white"
					shapeRendering="crispEdges"
					role="img"
				>
					<title>QR code for {CHURCH_INFO.website}</title>
					<path
						d={qr.path}
						fill="#000"
						transform={`translate(${QUIET} ${QUIET})`}
					/>
				</svg>
				<p className="font-bold font-heading text-hc-teal text-lg">
					{CHURCH_INFO.website}
				</p>
				<div className="flex flex-col gap-1.5 text-sm text-white/85">
					<span className="inline-flex items-center justify-center gap-1.5">
						<Clock className="size-4" aria-hidden="true" />
						{CHURCH_INFO.serviceTimes}
					</span>
					<span className="inline-flex items-center justify-center gap-1.5">
						<MapPin className="size-4" aria-hidden="true" />
						{CHURCH_INFO.address}, TX
					</span>
				</div>
			</section>
			<p className="text-center text-muted-foreground text-sm">
				Hold your phone up — they can scan it with their camera.
			</p>
		</main>
	);
}
