// Leader app — write a new page (docs/07 § 110).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { PageEditor } from "@/modules/pages/components/page-editor";

export const metadata: Metadata = { title: "New page" };

export default async function NewPagePage() {
	const user = await getCurrentUser();
	if (!can(user, "pages.manage")) notFound();
	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/announcements", label: "News & pages" }}
				title="New page"
				description="It starts Private so you can look it over. You can add a picture after saving."
			/>
			<PageEditor
				initial={{
					title: "",
					slug: "",
					summary: "",
					body: "",
					buttonLabel: "",
					buttonUrl: "",
					visibility: "private",
					onHome: true,
					homeFrom: "",
					homeUntil: "",
					sortOrder: "0",
				}}
			/>
		</main>
	);
}
