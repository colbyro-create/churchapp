// New registration (docs/07 § 79): made on its own, not as a calendar
// event. Connect a calendar event or check-in later on its Connections tab.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { AboutForm } from "@/modules/registrations/components/about-form";

export const metadata: Metadata = { title: "New registration" };

export default async function NewRegistrationPage() {
	const user = await getCurrentUser();
	if (!can(user, "registration.manage")) notFound();
	return (
		<main className="flex w-full flex-col gap-4">
			<PageHeader
				back={{ href: "/registrations", label: "Registrations" }}
				title="New registration"
				description="Start with the name and details. Next you'll set spots, prices and questions. It doesn't go on the calendar unless you connect a calendar event later (Connections tab)."
			/>
			<section className="max-w-3xl rounded-3xl border border-border bg-card p-4 sm:p-5">
				<AboutForm
					initial={{
						name: "",
						description: "",
						location: "",
						startDate: "",
						startTime: "",
						endDate: "",
						endTime: "",
						showInApp: true,
						guestsAllowed: false,
						featured: false,
					}}
				/>
			</section>
		</main>
	);
}
