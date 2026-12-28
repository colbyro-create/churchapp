// Check-in stickers (docs/07 § 138): what sticker check-in is, a test sheet
// to print on any printer, and the list of numbers + QR links to send to a
// label company. Each sticker = a 4-digit number + a QR code for /k/<number>.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { siteOrigin } from "@/lib/site-origin";
import { CheckinsTabs } from "@/modules/attendance/components/checkins-tabs";
import { PrintTagsButton } from "@/modules/attendance/components/print-tags";
import {
	STICKER_MAX,
	STICKER_MIN,
	stickerCsv,
	stickerRange,
	stickerUrl,
} from "@/modules/attendance/sticker-rules";
import { inviteQr } from "@/modules/congregation/invite-qr";
import { fieldCls } from "@/modules/service-planning/components/plan-ui";

export const metadata: Metadata = { title: "Check-in stickers" };
export const dynamic = "force-dynamic";

const QUIET = 2;
const MAX_SHEET = 120;

const STEPS = [
	"Turn on stickers for a service: Check-ins → the service → Settings → How kids check in.",
	"Put a roll of numbered stickers at the kids area (test with the sheet below first).",
	"A parent sticks one on their child and scans it with their phone camera. They pick which child — done. One sticker per child.",
	"The number on the sticker is the pick-up code. It shows on the parent's phone and on the room list.",
	"No phone, first-time guest or a dead battery? The kids desk can still find the family, type the sticker number, or print tags.",
];

export default async function StickersPage({
	searchParams,
}: {
	searchParams: Promise<{ from?: string; count?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "attendance.manage")) notFound();
	const sp = await searchParams;
	const from = Number(sp.from) || STICKER_MIN;
	const count = Math.min(MAX_SHEET, Math.max(1, Number(sp.count) || 20));
	const codes = stickerRange(from, count);
	const origin = await siteOrigin();
	const csv = stickerCsv(origin, stickerRange(STICKER_MIN, 1000));
	return (
		<main className="flex w-full flex-col gap-5">
			<CheckinsTabs active="checkins" />
			<PageHeader
				back={{ href: "/checkins", label: "Check-ins" }}
				title="Check-in stickers"
				description="The second way to check kids in: numbered stickers parents scan with their phone. No printer at the desk."
			/>

			<section className="hc-no-print rounded-2xl border bg-card p-5">
				<h2 className="mb-3 font-semibold text-lg">How it works</h2>
				<ol className="flex list-decimal flex-col gap-2 pl-5">
					{STEPS.map((s) => (
						<li key={s}>{s}</li>
					))}
				</ol>
			</section>

			<section className="hc-no-print rounded-2xl border bg-card p-5">
				<h2 className="font-semibold text-lg">Order stickers</h2>
				<p className="mb-3 text-muted-foreground">
					Download the list of sticker numbers 1000–1999 with each one&rsquo;s
					QR link, and send it to a label company (search &ldquo;custom QR code
					labels&rdquo;). Ask for round 2-inch stickers with the number printed
					big under the QR code. Numbers can repeat each roll.
				</p>
				<a
					href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}
					download="heart-city-checkin-stickers.csv"
					className="inline-flex h-12 items-center rounded-full bg-primary px-6 font-semibold text-primary-foreground"
				>
					Download sticker list (1,000)
				</a>
			</section>

			<section className="hc-no-print rounded-2xl border bg-card p-5">
				<h2 className="font-semibold text-lg">Test sheet</h2>
				<p className="mb-3 text-muted-foreground">
					Print a few on regular paper or label sheets to try it on a Sunday.
					Cut them out and tape them on.
				</p>
				<form method="get" className="flex flex-wrap items-end gap-3">
					<label className="flex flex-col gap-1 text-sm">
						<span className="font-semibold">Start at</span>
						<input
							name="from"
							type="number"
							min={STICKER_MIN}
							max={STICKER_MAX}
							defaultValue={from}
							className={`${fieldCls} w-32`}
						/>
					</label>
					<label className="flex flex-col gap-1 text-sm">
						<span className="font-semibold">How many</span>
						<input
							name="count"
							type="number"
							min={1}
							max={MAX_SHEET}
							defaultValue={count}
							className={`${fieldCls} w-28`}
						/>
					</label>
					<Button type="submit" variant="outline">
						Show
					</Button>
					<PrintTagsButton label="Print sheet" />
				</form>
			</section>

			<div className="hc-sticker-sheet grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-4">
				{codes.map((c) => {
					const qr = inviteQr(stickerUrl(origin, c));
					const box = qr.size + QUIET * 2;
					return (
						<div
							key={c}
							className="flex aspect-square break-inside-avoid flex-col items-center justify-center gap-1 rounded-full border border-gray-400 border-dashed bg-white p-6 text-black"
						>
							<svg
								viewBox={`0 0 ${box} ${box}`}
								className="aspect-square w-[62%]"
								shapeRendering="crispEdges"
								role="img"
							>
								<title>Sticker {c}</title>
								<path
									d={qr.path}
									fill="#000"
									transform={`translate(${QUIET} ${QUIET})`}
								/>
							</svg>
							<span className="font-black font-heading text-2xl tabular-nums tracking-widest">
								{c}
							</span>
							<span className="text-[0.55rem]">Heart City Kids</span>
						</div>
					);
				})}
			</div>
			<p className="hc-no-print text-muted-foreground text-sm">
				Scanning opens {stickerUrl(origin, codes[0] ?? "1000")} (sign-in first).{" "}
				<Link href="/checkins" className="text-hc-accent underline">
					Back to Check-ins
				</Link>
			</p>
		</main>
	);
}
