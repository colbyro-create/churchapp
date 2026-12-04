import { Search } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";

export const metadata: Metadata = { title: "Search" };

// For now, search hands off to the People list (the only searchable module).
export default async function SearchPage({
	searchParams,
}: {
	searchParams: Promise<{ q?: string }>;
}) {
	const user = await getCurrentUser();
	const { q } = await searchParams;
	const canSearchPeople = can(user, "dashboard.leader_cards");
	if (q?.trim() && canSearchPeople) {
		redirect(`/people?q=${encodeURIComponent(q.trim())}`);
	}
	return (
		<div className="mx-auto flex max-w-xl flex-col gap-4">
			<form method="get" className="relative">
				<Search
					className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground"
					aria-hidden="true"
				/>
				<label htmlFor="global-search" className="sr-only">
					Search
				</label>
				<Input
					id="global-search"
					name="q"
					type="search"
					autoFocus
					defaultValue={q ?? ""}
					placeholder={
						canSearchPeople ? "Search people by name or email" : "Search"
					}
					className="h-14 rounded-full pr-4 pl-12 text-base"
				/>
			</form>
			<p className="text-center text-muted-foreground text-sm">
				{canSearchPeople
					? "Searching people for now. Events, groups and more are coming."
					: "Search across events and groups is coming soon."}
			</p>
		</div>
	);
}
