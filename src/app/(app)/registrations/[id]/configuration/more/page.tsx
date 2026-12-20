// Set up → More options (docs/07 § 114): everything most events don't need,
// one tile each with what's set. Nothing here is needed to publish.

import {
	BadgePercent,
	BedDouble,
	ChevronRight,
	FileSignature,
	HandCoins,
	PackagePlus,
	ShieldCheck,
	Zap,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getSetupOverview } from "@/modules/registrations/setup-queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "More options · Registration" };

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export default async function MoreOptionsPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const o = await getSetupOverview(user, id);
	if (!o) notFound();
	const f = o.facts;
	const base = `/registrations/${id}/configuration`;
	const tiles = [
		{
			path: "/approval",
			icon: ShieldCheck,
			title: "Leader approval",
			about: "A leader says yes before each registration is confirmed.",
			on: f.requiresApproval ? "On" : null,
		},
		{
			path: "/add-ons",
			icon: PackagePlus,
			title: "Add-ons",
			about: "Extras people can add, like a T-shirt or a meal.",
			on: f.addOns ? plural(f.addOns, "add-on") : null,
		},
		{
			path: "/discounts",
			icon: BadgePercent,
			title: "Discounts",
			about: "Codes or automatic money off, with limits and last days.",
			on: f.discounts ? plural(f.discounts, "discount") : null,
		},
		{
			path: "/scholarships",
			icon: HandCoins,
			title: "Payments & scholarships",
			about: "How people pay, and letting them ask for help paying.",
			on: f.scholarships ? "Scholarships on" : null,
		},
		{
			path: "/assignments",
			icon: BedDouble,
			title: "Rooms & groups",
			about: "Put people in cabins, small groups, buses or teams.",
			on: f.assignmentTypes ? plural(f.assignmentTypes, "kind") : null,
		},
		{
			path: "/forms",
			icon: FileSignature,
			title: "Forms & waivers",
			about: "Words people agree to and sign before they finish.",
			on: f.forms ? plural(f.forms, "form") : null,
		},
		{
			path: "/automations",
			icon: Zap,
			title: "Automations",
			about: "Tag people when they're confirmed, and email staff.",
			on: f.hasAutomations ? "On" : null,
		},
	];
	return (
		<>
			<p className="text-muted-foreground">
				Most events don't need these. Turn on only what helps — you can publish
				without any of them.
			</p>
			<ul className="grid gap-3 sm:grid-cols-2">
				{tiles.map((t) => (
					<li key={t.path} className="min-w-0">
						<Link
							href={`${base}${t.path}`}
							className="flex h-full items-start gap-3 rounded-2xl border border-border bg-background p-4 hover:border-hc-teal"
						>
							<span className="grid size-11 shrink-0 place-items-center rounded-xl bg-hc-teal/15 text-hc-accent">
								<t.icon className="size-5" aria-hidden />
							</span>
							<span className="flex min-w-0 flex-1 flex-col gap-0.5">
								<span className="flex flex-wrap items-center gap-2 font-semibold">
									{t.title}
									{t.on ? (
										<span className="rounded-full bg-hc-teal/15 px-2 py-0.5 font-medium text-hc-accent text-xs">
											{t.on}
										</span>
									) : null}
								</span>
								<span className="text-muted-foreground text-sm">{t.about}</span>
							</span>
							<ChevronRight
								className="mt-3 size-4 shrink-0 text-muted-foreground"
								aria-hidden
							/>
						</Link>
					</li>
				))}
			</ul>
		</>
	);
}
