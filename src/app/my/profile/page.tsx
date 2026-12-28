// Congregation app — Profile: your own record, photo, and account.

import {
	ArrowLeftRight,
	Bell,
	Cake,
	ChevronRight,
	HandHelping,
	KeyRound,
	LifeBuoy,
	LogOut,
	Mail,
	MapPin,
	Pencil,
	Phone,
	ShieldCheck,
	Trash2,
	UsersRound,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { isStorageConfigured } from "@/lib/storage/s3";
import { signOutAction } from "@/modules/auth/actions";
import { NoRecordNotice } from "@/modules/congregation/components/no-record";
import { getMyFamily, listMyTeams } from "@/modules/congregation/queries";
import { listMyGroups } from "@/modules/groups/queries";
import { PersonAvatar } from "@/modules/people/components/person-avatar";
import { PhotoPicker } from "@/modules/people/components/photo-picker";
import {
	addressLines,
	displayName,
	formatLongDate,
	initials,
} from "@/modules/people/display";
import { resolveProfileEditAccess } from "@/modules/people/edit-access";
import { photoUrl } from "@/modules/people/photo-url";
import { getPerson } from "@/modules/people/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Profile" };

export default async function MyProfilePage({
	searchParams,
}: {
	searchParams: Promise<{ saved?: string }>;
}) {
	const user = await getCurrentUser();
	const { saved } = await searchParams;
	const person = user.personId ? await getPerson(user, user.personId) : null;
	const [photo, editAccess] = person
		? await Promise.all([
				photoUrl(person.photoKey),
				resolveProfileEditAccess(user, person.id),
			])
		: [null, null];
	const canChangePhoto = editAccess !== null && isStorageConfigured();
	const [family, groups, teams] = await Promise.all([
		person ? getMyFamily(user) : null,
		listMyGroups(user),
		listMyTeams(user),
	]);
	const others = family?.members.filter((m) => !m.isMe) ?? [];
	const myGroups = groups.filter(
		(g) => g.myStatus === "member" || g.myStatus === "leader",
	);
	const name = person
		? displayName(person)
		: `${user.firstName} ${user.lastName}`.trim() || user.email;
	const address = person ? addressLines(person) : [];
	const birthday = person ? formatLongDate(person.birthdate) : null;

	return (
		<main className="flex flex-col gap-5">
			<h1 className="font-extrabold font-heading text-3xl tracking-tight">
				My profile
			</h1>
			{saved ? (
				<p
					role="status"
					className="rounded-xl bg-hc-teal/15 px-4 py-3 font-medium text-sm"
				>
					Saved.
				</p>
			) : null}

			<section className="hc-card flex flex-col gap-4 p-5">
				<div className="flex items-center gap-4">
					<div className="flex flex-col items-center gap-2">
						<PersonAvatar
							url={photo}
							initials={
								person
									? initials(person)
									: (user.firstName[0] ?? user.email[0] ?? "?").toUpperCase()
							}
							className="size-20 text-xl"
						/>
						{person && canChangePhoto ? (
							<PhotoPicker personId={person.id} hasPhoto={photo !== null} />
						) : null}
					</div>
					<div className="min-w-0 flex-1">
						<h2 className="truncate font-extrabold font-heading text-2xl">
							{name}
						</h2>
						{person?.membershipStatus ? (
							<p className="text-muted-foreground text-sm">
								{person.membershipStatus.name}
							</p>
						) : null}
						{person?.household ? (
							<Link
								href="/my/family"
								className="text-hc-accent text-sm hover:underline"
							>
								{person.household.name}
							</Link>
						) : null}
					</div>
				</div>

				{person ? (
					<dl className="flex flex-col gap-3 text-base">
						<Item icon={Mail} label="Email">
							{person.email ?? user.email}
						</Item>
						<Item icon={Phone} label="Phone">
							{person.phone ?? <Missing />}
						</Item>
						<Item icon={MapPin} label="Address">
							{address.length ? (
								address.map((l) => <span key={l}>{l}</span>)
							) : (
								<Missing />
							)}
						</Item>
						<Item icon={Cake} label="Birthday">
							{birthday ?? <Missing />}
						</Item>
					</dl>
				) : (
					<NoRecordNotice back="/my/profile">
						We don&rsquo;t have a church profile for you yet.
					</NoRecordNotice>
				)}

				{person && editAccess ? (
					<Button asChild className="w-fit">
						<Link href="/my/profile/edit">
							<Pencil className="size-4" aria-hidden="true" /> Edit my info
						</Link>
					</Button>
				) : null}
			</section>

			{person ? (
				<Link href="/my/family" className="hc-card flex flex-col gap-3 p-5">
					<span className="flex items-center gap-3">
						<UsersRound className="size-6 text-hc-accent" aria-hidden="true" />
						<span className="flex-1 font-bold font-heading text-xl">
							My family
						</span>
						<ChevronRight
							className="size-5 text-muted-foreground"
							aria-hidden="true"
						/>
					</span>
					{others.length ? (
						<span className="flex flex-wrap gap-2">
							{others.map((m) => (
								<span
									key={m.id}
									className="rounded-full bg-muted px-3 py-1.5 font-medium text-sm"
								>
									{m.nickname || m.firstName}
									{m.isChild && m.age !== null ? `, ${m.age}` : ""}
								</span>
							))}
						</span>
					) : (
						<span className="text-muted-foreground">
							Add your spouse or kids so you can sign them up and check them in.
						</span>
					)}
				</Link>
			) : null}

			{myGroups.length || teams.length ? (
				<section className="hc-card flex flex-col gap-1 p-2">
					<h2 className="px-3 pt-3 pb-1 font-bold font-heading text-xl">
						Where I belong
					</h2>
					{myGroups.map((g) => (
						<Row
							key={g.id}
							href={`/my/groups/${g.id}`}
							icon={UsersRound}
							label={g.name}
							note={g.myStatus === "leader" ? "Group leader" : "Group"}
						/>
					))}
					{teams.map((t) => (
						<Row
							key={t.id}
							href={t.leads ? "/my/serving/team" : "/my/serving"}
							icon={HandHelping}
							label={t.name}
							note={t.leads ? "Team leader" : "Serve team"}
						/>
					))}
				</section>
			) : null}

			<section className="hc-card flex flex-col gap-1 p-2">
				<h2 className="px-3 pt-3 pb-1 font-bold font-heading text-xl">
					Settings
				</h2>
				<Row
					href="/my/notifications"
					icon={Bell}
					label="Notifications"
					note="Choose what alerts this phone gets"
				/>
				{user.authUserId ? (
					<Row
						href="/account/password"
						icon={KeyRound}
						label="Set or change password"
					/>
				) : null}
				{user.role !== "member" ? (
					<Row href="/" icon={ArrowLeftRight} label="Go to the leader app" />
				) : null}
				<Row href="/support" icon={LifeBuoy} label="Help & support" />
				<Row href="/privacy" icon={ShieldCheck} label="Privacy policy" />
				{user.authUserId ? (
					<form action={signOutAction}>
						<button
							type="submit"
							className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 text-left font-semibold text-base text-destructive hover:bg-muted"
						>
							<LogOut className="size-5" aria-hidden="true" />
							Sign out
						</button>
					</form>
				) : null}
				<Row
					href="/my/profile/delete"
					icon={Trash2}
					label="Delete my account"
					note="Remove your sign-in for this app"
				/>
			</section>
		</main>
	);
}

function Item(p: {
	icon: typeof Mail;
	label: string;
	children: React.ReactNode;
}) {
	const Icon = p.icon;
	return (
		<div className="flex gap-3">
			<Icon
				className="mt-1 size-5 shrink-0 text-muted-foreground"
				aria-hidden="true"
			/>
			<dt className="sr-only">{p.label}</dt>
			<dd className="flex flex-col">{p.children}</dd>
		</div>
	);
}

function Row(p: {
	href: string;
	icon: typeof Mail;
	label: string;
	note?: string;
}) {
	const Icon = p.icon;
	return (
		<Link
			href={p.href}
			className="flex min-h-14 items-center gap-3 rounded-2xl px-3 py-2 hover:bg-muted"
		>
			<Icon className="size-5 shrink-0 text-hc-accent" aria-hidden="true" />
			<span className="min-w-0 flex-1">
				<span className="block truncate font-semibold text-base">
					{p.label}
				</span>
				{p.note ? (
					<span className="block text-muted-foreground text-sm">{p.note}</span>
				) : null}
			</span>
			<ChevronRight
				className="size-5 shrink-0 text-muted-foreground"
				aria-hidden="true"
			/>
		</Link>
	);
}

function Missing() {
	return <span className="text-muted-foreground">Not added yet</span>;
}
