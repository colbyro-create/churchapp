// Members app — kids pre-check (docs/07 § 70). Parents tick which children
// are coming to an upcoming service; the kids desk confirms them on arrival
// and prints their tags.

import { Baby, ScanLine, ShieldCheck, Sticker } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import {
	cancelPrecheckFormAction,
	precheckFormAction,
} from "@/modules/attendance/checkin-actions";
import { PrecheckSubmit } from "@/modules/attendance/components/precheck-submit";
import {
	getMyPrecheck,
	type PrecheckService,
} from "@/modules/attendance/precheck";
import { getChurchPlace } from "@/modules/calendar/queries";
import { NoRecordNotice } from "@/modules/congregation/components/no-record";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const metadata: Metadata = { title: "Check-in" };
export const dynamic = "force-dynamic";

const STEPS = [
	{ icon: Baby, text: "Tick which of your kids are coming." },
	{
		icon: Sticker,
		text: "At the kids desk, give your name or code. Tags print there.",
	},
	{
		icon: ShieldCheck,
		text: "Only the grown-up with the matching pick-up tag can pick them up.",
	},
];

const STATUS: Record<string, string> = {
	pending: "Pre-checked",
	here: "Checked in",
	out: "Picked up",
};

/** Sticker check-in (docs/07 § 138): scan a sticker for each child. */
function StickerService({
	service: s,
	when,
}: {
	service: PrecheckService;
	when: string;
}) {
	return (
		<section className="hc-card flex flex-col gap-4 p-5">
			<div>
				<p className="font-extrabold font-heading text-xl">{s.eventName}</p>
				<p className="text-muted-foreground text-sm">
					{when}
					{s.title ? ` · ${s.title}` : ""}
				</p>
			</div>
			<div className="flex items-start gap-3.5 rounded-2xl bg-hc-sun/30 p-4">
				<ScanLine className="mt-1 size-7 shrink-0" aria-hidden="true" />
				<p className="text-lg">
					Grab a sticker at the kids area, put it on your child, then scan it
					with your phone&rsquo;s camera. One sticker per child.
				</p>
			</div>
			<ul className="flex flex-col gap-2">
				{s.kids.map((k) => (
					<li
						key={k.personId}
						className="flex items-center gap-3 rounded-2xl border p-4"
					>
						<span className="min-w-0 flex-1">
							<span className="block font-bold text-lg">{k.firstName}</span>
							<span className="block text-muted-foreground text-sm">
								{k.roomName ?? "Check in at the kids desk"}
							</span>
						</span>
						{k.status === "here" && k.code ? (
							<span className="text-right">
								<span className="block text-muted-foreground text-xs">
									Pick-up code
								</span>
								<span className="block font-black font-heading text-2xl tabular-nums tracking-widest">
									{k.code}
								</span>
							</span>
						) : k.status !== "none" ? (
							<span className="rounded-full bg-hc-teal/15 px-2.5 py-0.5 font-semibold text-sm">
								{STATUS[k.status]}
							</span>
						) : null}
					</li>
				))}
			</ul>
			<form method="get" action="/k" className="flex flex-wrap items-end gap-2">
				<label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
					<span className="font-semibold">
						Camera not working? Type the number
					</span>
					<input
						name="code"
						inputMode="numeric"
						pattern="[0-9]{4}"
						maxLength={4}
						required
						autoComplete="off"
						placeholder="4827"
						className="h-12 rounded-xl border bg-background px-3 font-bold text-lg tracking-widest"
					/>
				</label>
				<button
					type="submit"
					className="h-12 rounded-full border px-5 font-semibold"
				>
					Next
				</button>
			</form>
		</section>
	);
}

export default async function CheckInPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const sp = await searchParams;
	const user = await getCurrentUser();
	const screen = await getMyPrecheck(user);
	const { timezone } = await getChurchPlace();
	return (
		<main className="flex flex-col gap-6">
			<BackLink href="/my">Home</BackLink>
			<header className="flex flex-col gap-2">
				<h1 className="font-extrabold font-heading text-4xl tracking-tight">
					Kids <span className="text-hc-coral">check-in</span>
				</h1>
				<p className="text-lg text-muted-foreground">
					Pre-check your kids before you arrive, so drop-off is quick.
				</p>
			</header>
			<Done msg={sp.done} />
			<Msg msg={sp.msg} />

			{!screen.hasRecord ? (
				<NoRecordNotice back="/my/check-in">
					Set up your profile and add your kids under My family, then you can
					check them in here.
				</NoRecordNotice>
			) : !screen.hasChildren ? (
				<section className="hc-card p-5 text-muted-foreground">
					We don&rsquo;t have any children on your family&rsquo;s record. Check
					them in at the kids desk, and we&rsquo;ll add them there.
				</section>
			) : screen.services.length === 0 ? (
				<section className="hc-card p-5 text-muted-foreground">
					Pre-check opens the day before each service. Come back then — or check
					in at the kids desk when you arrive.
				</section>
			) : (
				screen.services.map((s) => {
					if (s.style === "stickers")
						return (
							<StickerService
								key={`${s.eventId}-${s.key}`}
								service={s}
								when={formatInCampusTz(s.startsAt, timezone, "long")}
							/>
						);
					const open = s.kids.filter((k) => k.status === "none" && k.roomId);
					const pending = s.kids.filter((k) => k.status === "pending");
					return (
						<section
							key={`${s.eventId}-${s.key}`}
							className="hc-card flex flex-col gap-4 p-5"
						>
							<div>
								<p className="font-extrabold font-heading text-xl">
									{s.eventName}
								</p>
								<p className="text-muted-foreground text-sm">
									{formatInCampusTz(s.startsAt, timezone, "long")}
									{s.title ? ` · ${s.title}` : ""}
								</p>
							</div>
							{pending[0]?.code ? (
								<p className="rounded-2xl bg-hc-sun/30 p-4 text-center">
									<span className="block text-sm">Your pick-up code</span>
									<span className="block font-black font-heading text-4xl tracking-[0.2em]">
										{pending[0].code}
									</span>
									<span className="block text-muted-foreground text-xs">
										Give your name or this code at the kids desk.
									</span>
								</p>
							) : null}
							<form action={precheckFormAction} className="flex flex-col gap-3">
								<input type="hidden" name="eventId" value={s.eventId} />
								<input type="hidden" name="key" value={s.key} />
								<ul className="flex flex-col gap-2">
									{s.kids.map((k) => {
										const can = k.status === "none" && Boolean(k.roomId);
										return (
											<li key={k.personId}>
												<label
													className={`flex items-center gap-3 rounded-2xl border p-4 ${can ? "cursor-pointer" : ""}`}
												>
													<input
														type="checkbox"
														name="personId"
														value={k.personId}
														defaultChecked={can}
														disabled={!can}
														className="size-6 accent-[var(--hc-teal,#0197b2)]"
													/>
													<span className="min-w-0 flex-1">
														<span className="block font-bold text-lg">
															{k.firstName}
														</span>
														<span className="block text-muted-foreground text-sm">
															{k.roomName ?? "Check in at the kids desk"}
														</span>
													</span>
													{k.status !== "none" ? (
														<span className="rounded-full bg-hc-teal/15 px-2.5 py-0.5 font-semibold text-sm">
															{STATUS[k.status]}
														</span>
													) : null}
												</label>
											</li>
										);
									})}
								</ul>
								{open.length ? <PrecheckSubmit /> : null}
							</form>
							{pending.length && s.sessionId ? (
								<form action={cancelPrecheckFormAction}>
									<input type="hidden" name="sessionId" value={s.sessionId} />
									<button
										type="submit"
										className="font-semibold text-muted-foreground text-sm underline"
									>
										Not coming? Cancel pre-check
									</button>
								</form>
							) : null}
						</section>
					);
				})
			)}

			<section className="hc-card flex flex-col gap-4 p-5">
				<p className="font-extrabold font-heading text-xl">How it works</p>
				<ul className="flex flex-col gap-4">
					{STEPS.map(({ icon: Icon, text }) => (
						<li key={text} className="flex items-start gap-3.5">
							<span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-hc-sun text-hc-deep">
								<Icon className="size-5" aria-hidden="true" />
							</span>
							<span className="pt-2.5">{text}</span>
						</li>
					))}
				</ul>
			</section>
		</main>
	);
}
