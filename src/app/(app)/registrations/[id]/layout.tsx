// One registration in the leader app (docs/07 § 56): header (picture, name,
// date, who can see it, open/closed) with an Actions menu, then tabs across
// the top — Registrations, Payments, Assignments, Check-in, Configuration,
// Automations (docs/07 § 58).

import {
	CalendarDays,
	Check,
	ChevronDown,
	Download,
	ExternalLink,
	Eye,
	Lock,
	Mail,
	Settings,
	Share2,
	Ticket,
	X,
} from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Menu } from "@/components/menu";
import { menuItem } from "@/components/menu-item";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { signedImageUrl } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import { setRegistrationClosedFormAction } from "@/modules/registrations/actions";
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
		...(manage
			? [{ href: `${base}/configuration`, label: "Configuration" }]
			: []),
		...(manage ? [{ href: `${base}/automations`, label: "Automations" }] : []),
	];

	return (
		<div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
			<Link
				href="/registrations"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Registrations
			</Link>
			<header className="flex flex-wrap items-center gap-4">
				{imageUrl ? (
					// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
					<img
						src={imageUrl}
						alt=""
						className="aspect-video w-36 rounded-2xl object-cover sm:w-44"
					/>
				) : (
					<span className="flex size-16 items-center justify-center rounded-2xl bg-hc-coral/20 text-hc-coral">
						<Ticket className="size-7" aria-hidden />
					</span>
				)}
				<div className="min-w-0 flex-1">
					<h1 className="font-extrabold font-heading text-2xl leading-tight">
						{h.eventName}
					</h1>
					<div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground text-sm">
						<span className="flex items-center gap-1">
							<CalendarDays className="size-4" aria-hidden />
							{formatInCampusTz(
								h.startsAt,
								timezone,
								h.allDay ? "date" : "datetime",
							)}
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
						className="flex h-9 items-center gap-1.5 rounded-xl border border-border px-3 text-sm hover:bg-accent"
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
						summaryClassName="h-9 rounded-xl border border-border px-3 text-sm hover:bg-accent"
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
						{can(user, "calendar.view") ? (
							<Link href={`/calendar/events/${h.eventId}`} className={menuItem}>
								<CalendarDays className="size-4" aria-hidden /> Event on the
								calendar
							</Link>
						) : null}
						{can(user, "calendar.view") ? (
							<Link
								href={`/calendar/events/${h.eventId}/share`}
								className={menuItem}
							>
								<Share2 className="size-4" aria-hidden /> Share
							</Link>
						) : null}
						{manage ? (
							<Link
								href={`${base}/configuration/settings#delete`}
								className={`${menuItem} text-destructive`}
							>
								<X className="size-4" aria-hidden /> Turn off sign-ups
							</Link>
						) : null}
					</Menu>
				</div>
			</header>
			<RegTabs tabs={tabs} />
			<div className="min-w-0">{children}</div>
		</div>
	);
}
