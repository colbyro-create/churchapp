// Members app — giving QR code (docs/07 § 82): a big code for the church's
// Planning Center giving page, to show someone or put on a slide or poster.

import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { HcMark } from "@/components/brand/hc-mark";
import { churchGivingUrl } from "@/lib/giving";
import { inviteQr } from "@/modules/congregation/invite-qr";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Giving QR code" };

const QUIET = 4;

export default function GivingQrPage() {
	const url = churchGivingUrl();
	const qr = inviteQr(url);
	const box = qr.size + QUIET * 2;
	const shown = url.replace(/^https:\/\//, "").replace(/\/$/, "");
	return (
		<main className="flex flex-col gap-5">
			<BackLink href="/my/giving">Giving</BackLink>
			<section className="mx-auto flex w-full max-w-sm flex-col items-center gap-5 rounded-[2rem] bg-hc-deep p-6 text-center text-white shadow-xl">
				<HcMark className="h-9 w-auto text-hc-teal" title="" />
				<p className="font-extrabold font-heading text-2xl leading-tight">
					Give to
					<br />
					Heart City Church
				</p>
				<svg
					viewBox={`0 0 ${box} ${box}`}
					className="aspect-square w-full max-w-[17rem] rounded-2xl bg-white"
					shapeRendering="crispEdges"
					role="img"
				>
					<title>QR code for {shown}</title>
					<path
						d={qr.path}
						fill="#000"
						transform={`translate(${QUIET} ${QUIET})`}
					/>
				</svg>
				<p className="break-all font-bold font-heading text-hc-teal">{shown}</p>
				<p className="text-sm text-white/85">
					Scan with your phone&rsquo;s camera to give securely.
				</p>
			</section>
			<p className="text-center text-muted-foreground text-sm">
				Take a screenshot to use it on a slide, bulletin or poster.
			</p>
		</main>
	);
}
