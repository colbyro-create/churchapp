// Congregation app — Profile: your own record, photo, and account.

import {
	ArrowLeftRight,
	Cake,
	KeyRound,
	Mail,
	MapPin,
	Pencil,
	Phone,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { isStorageConfigured } from "@/lib/storage/s3";
import { signOutAction } from "@/modules/auth/actions";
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
								className="text-hc-teal-dark text-sm hover:underline"
							>
								{person.household.name}
							</Link>
						) : null}
					</div>
				</div>

				{person ? (
					<dl className="flex flex-col gap-2.5 text-sm">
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
					<p className="rounded-2xl bg-muted p-4 text-sm">
						Your account isn&rsquo;t linked to your church record yet. The
						church office can link it for you.
					</p>
				)}

				{person && editAccess ? (
					<Button asChild className="w-fit rounded-xl">
						<Link href="/my/profile/edit">
							<Pencil className="size-4" aria-hidden="true" /> Edit my info
						</Link>
					</Button>
				) : null}
			</section>

			{user.authUserId || user.role !== "member" ? (
				<section className="hc-card flex flex-col gap-1 p-2 text-sm">
					<h2 className="px-3 pt-2 pb-1 font-bold font-heading text-base">
						Account
					</h2>
					{user.authUserId ? (
						<Link
							href="/account/password"
							className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 hover:bg-accent"
						>
							<KeyRound
								className="size-4 text-muted-foreground"
								aria-hidden="true"
							/>
							Set or change password
						</Link>
					) : null}
					{user.role !== "member" ? (
						<Link
							href="/"
							className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 hover:bg-accent"
						>
							<ArrowLeftRight
								className="size-4 text-muted-foreground"
								aria-hidden="true"
							/>
							Go to the leader app
						</Link>
					) : null}
					{user.authUserId ? (
						<form action={signOutAction}>
							<button
								type="submit"
								className="w-full rounded-xl px-3 py-2.5 text-left text-destructive hover:bg-accent"
							>
								Sign out
							</button>
						</form>
					) : null}
				</section>
			) : null}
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
				className="mt-0.5 size-4 shrink-0 text-muted-foreground"
				aria-hidden="true"
			/>
			<dt className="sr-only">{p.label}</dt>
			<dd className="flex flex-col">{p.children}</dd>
		</div>
	);
}

function Missing() {
	return <span className="text-muted-foreground">Not added yet</span>;
}
