import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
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
			<PageHeader
				back={{ href: "/services", label: "Services" }}
				title="New service type"
				description="For example Sunday Service, VBS, Youth or a Special Service. Each type has its own templates."
			/>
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
