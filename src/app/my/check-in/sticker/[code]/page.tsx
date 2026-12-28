// Members app — a parent scanned a check-in sticker (docs/07 § 138). They
// pick which child wears this sticker; the child is checked in to their room
// and the sticker number is the pick-up code.

import { Sticker } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { PrecheckSubmit } from "@/modules/attendance/components/precheck-submit";
import { getStickerScreen } from "@/modules/attendance/sticker";
import { stickerCheckInFormAction } from "@/modules/attendance/sticker-actions";
import { getChurchPlace } from "@/modules/calendar/queries";
import { NoRecordNotice } from "@/modules/congregation/components/no-record";
import { Msg } from "@/modules/service-planning/components/plan-ui";

export const metadata: Metadata = { title: "Sticker check-in" };
export const dynamic = "force-dynamic";

function Note({ children }: { children: React.ReactNode }) {
	return (
		<section className="hc-card p-5 text-lg text-muted-foreground">
			{children}
		</section>
	);
}

export default async function StickerPage({
	params,
	searchParams,
}: {
	params: Promise<{ code: string }>;
	searchParams: Promise<{ msg?: string }>;
}) {
	const [{ code }, sp] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	const screen = await getStickerScreen(user, code);
	const { timezone } = await getChurchPlace();
	return (
		<main className="flex flex-col gap-6">
			<BackLink href="/my/check-in">Kids check-in</BackLink>
			<header className="flex items-center gap-4">
				<span className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-hc-sun text-hc-deep">
					<Sticker className="size-8" aria-hidden="true" />
				</span>
				<div>
					<p className="text-muted-foreground">Sticker</p>
					<h1 className="font-black font-heading text-5xl tabular-nums tracking-[0.15em]">
						{screen.kind === "ready" ? screen.code : code.slice(0, 4)}
					</h1>
				</div>
			</header>
			<Msg msg={sp.msg} />

			{screen.kind === "bad_code" ? (
				<Note>
					That doesn&rsquo;t look like one of our stickers. Try scanning it
					again, or check in at the kids desk.
				</Note>
			) : screen.kind === "no_record" ? (
				<NoRecordNotice back={`/my/check-in/sticker/${code}`}>
					Set up your profile and add your kids under My family, then scan the
					sticker again. Or check in at the kids desk.
				</NoRecordNotice>
			) : screen.kind === "no_children" ? (
				<Note>
					We don&rsquo;t have any children on your family&rsquo;s record yet.
					Check in at the kids desk and we&rsquo;ll add them there.
				</Note>
			) : screen.kind === "closed" ? (
				<Note>
					Sticker check-in opens 90 minutes before the service. If you&rsquo;re
					here now, check in at the kids desk.
				</Note>
			) : (
				screen.services.map((s) => {
					const open = s.kids.filter((k) => !k.checkedInWith && k.roomName);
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
							{s.stickerYours ? (
								<p className="rounded-2xl bg-hc-teal/15 p-4 text-lg">
									<strong>{s.stickerYours}</strong> is checked in with this
									sticker. Show this number at pick-up.
								</p>
							) : s.stickerTaken ? (
								<p className="rounded-2xl bg-hc-coral/15 p-4 text-lg">
									This sticker is already on another child. Grab a new sticker
									and scan that one.
								</p>
							) : open.length === 0 ? (
								<p className="text-lg text-muted-foreground">
									Your kids are already checked in for this service.
								</p>
							) : (
								<form
									action={stickerCheckInFormAction}
									className="flex flex-col gap-3"
								>
									<input type="hidden" name="code" value={screen.code} />
									<input type="hidden" name="eventId" value={s.eventId} />
									<input type="hidden" name="key" value={s.key} />
									<p className="font-semibold text-lg">
										Who is wearing this sticker?
									</p>
									<ul className="flex flex-col gap-2">
										{s.kids.map((k) => {
											const can = !k.checkedInWith && Boolean(k.roomName);
											return (
												<li key={k.personId}>
													<label
														className={`flex items-center gap-3 rounded-2xl border p-4 ${can ? "cursor-pointer has-[:checked]:border-primary has-[:checked]:bg-primary/5" : "opacity-60"}`}
													>
														<input
															type="radio"
															name="personId"
															value={k.personId}
															required
															disabled={!can}
															defaultChecked={can && open.length === 1}
															className="size-6 accent-[var(--hc-teal,#0197b2)]"
														/>
														<span className="min-w-0 flex-1">
															<span className="block font-bold text-lg">
																{k.firstName}
															</span>
															<span className="block text-muted-foreground text-sm">
																{k.checkedInWith
																	? `Checked in · code ${k.checkedInWith}`
																	: k.pickedUp
																		? "Picked up earlier"
																		: (k.roomName ??
																			"Check in at the kids desk")}
															</span>
														</span>
													</label>
												</li>
											);
										})}
									</ul>
									<PrecheckSubmit label="Check in" busy="Checking in…" />
									<p className="text-muted-foreground text-sm">
										One sticker per child. For a brother or sister, use the next
										sticker and scan it.
									</p>
								</form>
							)}
						</section>
					);
				})
			)}
		</main>
	);
}
