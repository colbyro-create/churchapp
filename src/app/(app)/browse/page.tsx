import type { Metadata } from "next";
import Link from "next/link";
import { MODULE_TILES, type ModuleTile } from "@/components/shell/nav-config";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";

export const metadata: Metadata = { title: "Browse" };

export default async function BrowsePage() {
	const user = await getCurrentUser();
	// A tile links only when its module exists AND this person may open it.
	const allowed: Record<string, boolean> = {
		// No resource → true only with directory-wide / module-wide access.
		people: can(user, "people.read"),
		calendar: can(user, "calendar.view"),
		services: can(user, "serviceplan.read"),
		// Everyone with a person record can see open sign-ups.
		registrations: can(user, "registration.view") || Boolean(user.personId),
		groups: can(user, "group.view"),
		"check-ins": can(user, "attendance.view"),
		account: user.role === "admin",
	};
	return (
		<ul className="grid grid-cols-3 gap-2.5 sm:gap-4">
			{MODULE_TILES.map((tile) => (
				<li key={tile.key}>
					<Tile tile={tile} enabled={Boolean(tile.href && allowed[tile.key])} />
				</li>
			))}
		</ul>
	);
}

function Tile({ tile, enabled }: { tile: ModuleTile; enabled: boolean }) {
	const Icon = tile.icon;
	const inner = (
		<>
			<span
				className={`flex size-11 items-center justify-center rounded-2xl sm:size-14 ${tile.chip} ${enabled ? "" : "opacity-60"}`}
			>
				<Icon className="size-6 sm:size-7" aria-hidden="true" />
			</span>
			<span className="flex flex-col gap-0.5">
				<span className="font-bold text-sm leading-tight sm:text-base">
					{tile.label}
				</span>
				<span className="hidden text-muted-foreground text-sm sm:block">
					{tile.description}
				</span>
			</span>
			{tile.href ? null : (
				<span className="mt-auto w-fit rounded-full bg-muted px-2 py-0.5 font-medium text-[10px] text-muted-foreground sm:px-2.5 sm:text-xs">
					Coming soon
				</span>
			)}
		</>
	);
	const cls =
		"flex h-full min-h-32 flex-col items-center gap-2 rounded-2xl border bg-card p-3 text-center shadow-sm sm:min-h-44 sm:items-start sm:gap-3 sm:rounded-3xl sm:p-5 sm:text-left";
	if (!enabled) {
		return (
			<div className={cls} aria-disabled="true">
				{inner}
			</div>
		);
	}
	return (
		<Link
			href={tile.href as string}
			className={`${cls} transition hover:-translate-y-0.5 hover:border-hc-teal/60 hover:shadow-lg`}
		>
			{inner}
		</Link>
	);
}
