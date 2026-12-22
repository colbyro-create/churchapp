// One registration in the leader app (docs/07 § 56): header (picture, name,
// date, who can see it, open/closed) with an Actions menu, then tabs across
// the top — Set up (docs/07 § 97: the 7 steps, connections and automations
// live there), Registrations, Payments, Assignments, Check-in. A draft gets
// a banner pointing at Publish.

import {
	Archive,
	ArchiveRestore,
	CalendarDays,
	Check,
	ChevronDown,
	Download,
	ExternalLink,
	Eye,
	Lock,
	Mail,
	PencilLine,
	Settings,
	Share2,
	Ticket,
	Trash2,
	X,
} from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Menu } from "@/components/menu";
import { menuButton, menuItem } from "@/components/menu-item";
import { PAGE_TITLE } from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { signedImageUrl } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	archiveRegistrationFormAction,
	setRegistrationClosedFormAction,
} from "@/modules/registrations/actions";
import {
	type RegTab,
	RegTabs,
} from "@/modules/registrations/components/reg-tabs";
import { getRegistrationHeader } from "@/modules/registrations/queries";
import { registrationStatus } from "@/modules/registrations/status";

export default async function RegistrationLayout({
	params,
	children,
}: {
	params: Promise<{ id: string }>;
	children: React.ReactNode;
}) {
	const user = await getCurrentUser();
	if (!can(user, "registration.view")) {
		const { id } = await params;
		redirect(`/my/signups/${id}`);
	}
	const { id } = await params;
	const h = await getRegistrationHeader(user, id);
	if (!h) notFound();
	const [imageUrl, { timezone }] = await Promise.all([
		signedImageUrl(h.imageKey),
		getChurchPlace(),
	]);
	const base = `/registrations/${h.id}`;
	const manage = can(user, "registration.manage");
	const edit = can(user, "registration.edit");
	const st = registrationStatus({ window: h.window });
	const tabs: RegTab[] = [
		...(manage ? [{ href: `${base}/configuration`, label: "Set up" }] : []),
		{
			href: base,
			label: "Registrations",
			exact: true,
			also: [`${base}/submissions`],
		},
		...(can(user, "registration.payments")
			? [{ href: `${base}/payments`, label: "Payments" }]
			: []),
		{ href: `${base}/assignments`, label: "Assignments" },
		...(edit ? [{ href: `${base}/check-in`, label: "Check-in" }] : []),
		{ href: `${base}/invite`, label: "Invite" },
		// Managers connect things in Set up → Date & calendar.
		...(manage ? [] : [{ href: `${base}/connections`, label: "Connections" }]),
	];

	return (
		<div className="flex w-full flex-col gap-4">
			<BackLink
				href={
					h.archivedAt ? "/registrations?status=archived" : "/registrations"
				}
			>
				Registrations
			</BackLink>
			<header className="flex flex-wrap items-center gap-4">
				{imageUrl ? (
					// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
					<img
						src={imageUrl}
						alt=""
						className="aspect-video w-36 rounded-2xl object-cover sm:w-44"
					/>
				) : (
					<span className="flex size-16 items-center justify-center rounded-2xl bg-hc-teal/15 text-hc-teal-dark">
						<Ticket className="size-7" aria-hidden />
					</span>
				)}
				<div className="min-w-[min(100%,14rem)] flex-1">
					<h1 className={PAGE_TITLE}>{h.eventName}</h1>
					<div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground text-sm">
						<span className="flex items-center gap-1">
							<CalendarDays className="size-4" aria-hidden />
							{h.startsAt
								? formatInCampusTz(
										h.startsAt,
										timezone,
										h.allDay ? "date" : "datetime",
									)
								: "No date"}
						</span>
						<span className="flex items-center gap-1">
							{h.isPublic ? (
								<>
									<Eye className="size-4" aria-hidden /> Public
								</>
							) : (
								<>
									<Lock className="size-4" aria-hidden /> Members only
								</>
							)}
						</span>
						<span className="flex items-center gap-1">
							{st.open ? (
								<Check className="size-4" aria-hidden />
							) : h.draft ? (
								<PencilLine className="size-4" aria-hidden />
							) : (
								<X className="size-4" aria-hidden />
							)}
							{st.text}
						</span>
					</div>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<Link
						href={`/my/signups/${h.id}`}
						className="flex h-11 items-center gap-1.5 rounded-full border border-border px-4 text-base hover:bg-accent"
					>
						<ExternalLink className="size-4" aria-hidden />
						Sign-up page
					</Link>
					<Menu
						label={
							<>
								Actions <ChevronDown className="size-4" aria-hidden />
							</>
						}
						summaryClassName={menuButton}
					>
						{manage ? (
							<form action={setRegistrationClosedFormAction}>
								<input type="hidden" name="id" value={h.id} />
								<input
									type="hidden"
									name="isClosed"
									value={h.isClosed ? "false" : "true"}
								/>
								<input type="hidden" name="back" value={base} />
								<button type="submit" className={menuItem}>
									{h.isClosed ? (
										<>
											<Check className="size-4" aria-hidden /> Reopen
											registration
										</>
									) : (
										<>
											<X className="size-4" aria-hidden /> Close registration
										</>
									)}
								</button>
							</form>
						) : null}
						{edit ? (
							<Link href={`${base}/email`} className={menuItem}>
								<Mail className="size-4" aria-hidden /> Email everyone
							</Link>
						) : null}
						{edit ? (
							<Link href={`${base}/download`} className={menuItem}>
								<Download className="size-4" aria-hidden /> Download spreadsheet
							</Link>
						) : null}
						{manage ? (
							<Link
								href={`${base}/configuration/settings`}
								className={menuItem}
							>
								<Settings className="size-4" aria-hidden /> Settings
							</Link>
						) : null}
						{h.eventId && can(user, "calendar.view") ? (
							<Link href={`/calendar/events/${h.eventId}`} className={menuItem}>
								<CalendarDays className="size-4" aria-hidden /> Event on the
								calendar
							</Link>
						) : null}
						{h.eventId && can(user, "calendar.view") ? (
							<Link
								href={`/calendar/events/${h.eventId}/share`}
								className={menuItem}
							>
								<Share2 className="size-4" aria-hidden /> Share
							</Link>
						) : null}
						{manage ? (
							<form action={archiveRegistrationFormAction}>
								<input type="hidden" name="id" value={h.id} />
								<input
									type="hidden"
									name="archived"
									value={h.archivedAt ? "false" : "true"}
								/>
								<button type="submit" className={menuItem}>
									{h.archivedAt ? (
										<>
											<ArchiveRestore className="size-4" aria-hidden /> Bring
											back from archive
										</>
									) : (
										<>
											<Archive className="size-4" aria-hidden /> Archive
										</>
									)}
								</button>
							</form>
						) : null}
						{manage ? (
							<Link
								href={`${base}/delete`}
								className={`${menuItem} text-destructive`}
							>
								<Trash2 className="size-4" aria-hidden />{" "}
								{h.eventId ? "Turn off sign-ups" : "Delete registration"}
							</Link>
						) : null}
					</Menu>
				</div>
			</header>
			{h.archivedAt ? (
				<div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-hc-sun p-3 text-hc-deep">
					<p className="flex items-center gap-2 font-medium">
						<Archive className="size-5" aria-hidden />
						Archived {formatInCampusTz(h.archivedAt, timezone, "date")}. It's
						hidden from the lists and nobody can sign up.
					</p>
					{manage ? (
						<form action={archiveRegistrationFormAction}>
							<input type="hidden" name="id" value={h.id} />
							<input type="hidden" name="archived" value="false" />
							<button
								type="submit"
								className="flex h-11 items-center gap-1.5 rounded-full bg-hc-deep px-4 font-semibold text-white"
							>
								<ArchiveRestore className="size-4" aria-hidden /> Bring back
							</button>
						</form>
					) : null}
				</div>
			) : null}
			{h.draft && !h.archivedAt ? (
				<div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-hc-sun/25 p-3 ring-1 ring-hc-sun/60">
					<p className="flex items-center gap-2 font-medium">
						<span className="rounded-full bg-hc-sun px-2.5 py-0.5 font-semibold text-hc-deep text-sm">
							Draft
						</span>
						Only leaders can see it. Members can't sign up until it's published.
					</p>
					{manage ? (
						<Link
							href={`${base}/configuration/publish`}
							className="flex h-11 items-center rounded-full bg-hc-deep px-5 font-semibold text-white dark:bg-hc-teal dark:text-hc-deep"
						>
							Go to Publish
						</Link>
					) : null}
				</div>
			) : null}
			<RegTabs tabs={tabs} />
			<div className="min-w-0">{children}</div>
		</div>
	);
}
