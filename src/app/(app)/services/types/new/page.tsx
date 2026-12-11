import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { Msg } from "@/modules/service-planning/components/plan-ui";
import { createServiceTypeFormAction } from "@/modules/service-planning/plans-actions";
import { TypeFields } from "../type-form";

export const metadata: Metadata = { title: "New service type" };

export default async function NewServiceTypePage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string }>;
}) {
	const { msg } = await searchParams;
	const user = await getCurrentUser();
	if (!can(user, "servicetype.manage")) redirect("/services");
	return (
		<main className="mx-auto flex w-full max-w-lg flex-col gap-6">
			<div>
				<Link
					href="/services"
					className="text-muted-foreground text-sm hover:underline"
				>
					← Services
				</Link>
				<h1 className="font-heading font-extrabold text-2xl tracking-tight">
					New service type
				</h1>
				<p className="text-muted-foreground text-sm">
					For example Sunday Service, VBS, Youth or a Special Service. Each type
					has its own templates.
				</p>
			</div>
			<Msg msg={msg} />
			<form
				action={createServiceTypeFormAction}
				className="flex flex-col gap-4 rounded-2xl border bg-card p-4"
			>
				<input type="hidden" name="back" value="/services/types/new" />
				<TypeFields />
				<Button type="submit" className="self-start">
					Create
				</Button>
			</form>
		</main>
	);
}
