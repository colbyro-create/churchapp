// All service types, archived ones too (docs/07 § 59).

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { listServiceTypes } from "@/modules/service-planning/plans-queries";

export const metadata: Metadata = { title: "Service types" };
export const dynamic = "force-dynamic";

export default async function ServiceTypesPage() {
	const user = await getCurrentUser();
	if (!can(user, "serviceplan.read")) redirect("/");
	const types = await listServiceTypes(user, { includeArchived: true });
	return (
		<main className="mx-auto flex w-full max-w-3xl flex-col gap-6">
			<div className="flex items-end gap-3">
				<div>
					<Link
						href="/services"
						className="text-muted-foreground text-sm hover:underline"
					>
						← Services
					</Link>
					<h1 className="font-heading font-extrabold text-2xl tracking-tight">
						Service types
					</h1>
				</div>
				{can(user, "servicetype.manage") ? (
					<Button asChild size="sm" className="ml-auto">
						<Link href="/services/types/new">New service type</Link>
					</Button>
				) : null}
			</div>
			<ul className="divide-y overflow-hidden rounded-2xl border bg-card">
				{types.map((t) => (
					<li key={t.id}>
						<Link
							href={`/services/types/${t.id}`}
							className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50"
						>
							<span className="min-w-0 flex-1">
								<span className="block font-medium">{t.name}</span>
								<span className="block text-muted-foreground text-xs">
									{t.templateCount === 1
										? "1 template"
										: `${t.templateCount} templates`}
									{t.defaultTime ? ` · usually ${t.defaultTime}` : ""}
								</span>
							</span>
							{!t.isActive ? (
								<span className="rounded-full bg-muted px-2 py-0.5 text-xs">
									Archived
								</span>
							) : null}
						</Link>
					</li>
				))}
			</ul>
		</main>
	);
}
