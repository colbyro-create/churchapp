// One form (docs/07 § 135): header (title, View, Actions) and tabs
// Submissions · Fields · Automations · Settings, like a full-page builder.

import { ExternalLink, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Menu } from "@/components/menu";
import { menuButton, menuItem } from "@/components/menu-item";
import { PAGE_TITLE } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { VisibilityPill } from "@/components/visibility-choice";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { copyFormFormAction } from "@/modules/forms/actions";
import { getForm } from "@/modules/forms/queries";
import { countAutomations } from "@/modules/forms/rules";

export default async function FormLayout({
	params,
	children,
}: {
	params: Promise<{ id: string }>;
	children: React.ReactNode;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const manage = can(user, "forms.manage");
	const read = can(user, "forms.submissions");
	if (!manage && !read) notFound();
	const form = await getForm(user, id);
	if (!form) notFound();
	const base = `/people/forms/${form.id}`;
	const tabs = [
		...(read
			? [
					{
						href: `${base}/responses`,
						label: `Submissions${form.total ? ` (${form.total})` : ""}`,
					},
				]
			: []),
		...(manage
			? [
					{ href: base, label: "Fields", exact: true },
					{
						href: `${base}/automations`,
						label: `Automations${countAutomations(form) ? ` (${countAutomations(form)})` : ""}`,
					},
					{ href: `${base}/settings`, label: "Settings" },
				]
			: []),
	];

	return (
		<div className="flex w-full flex-col gap-5">
			<BackLink href="/people/forms">Forms</BackLink>
			<header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
				<div className="min-w-0 flex-1 basis-64">
					<h1 className={PAGE_TITLE}>{form.title}</h1>
					<div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
						<VisibilityPill value={form.isOpen ? "link" : "private"} />
						{form.fresh > 0 ? (
							<span className="rounded-full bg-hc-coral px-2.5 py-0.5 font-semibold text-white text-xs">
								{form.fresh} new
							</span>
						) : null}
					</div>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<Link
						href={`/forms/${form.id}`}
						target="_blank"
						className={`${menuButton} inline-flex items-center gap-2`}
					>
						<ExternalLink className="size-4" aria-hidden /> View
					</Link>
					{manage ? (
						<Menu
							label={
								<>
									Actions <MoreHorizontal className="size-4" aria-hidden />
								</>
							}
							summaryClassName={`${menuButton} inline-flex items-center gap-2`}
						>
							<Link href={`${base}/settings#share`} className={menuItem}>
								Share link &amp; QR
							</Link>
							<form action={copyFormFormAction}>
								<input type="hidden" name="id" value={form.id} />
								<button type="submit" className={menuItem}>
									Make a copy
								</button>
							</form>
							<Link
								href={`${base}/settings#delete`}
								className={`${menuItem} text-rose-600`}
							>
								Delete form
							</Link>
						</Menu>
					) : null}
				</div>
			</header>
			<SectionTabs label="Form" tabs={tabs} />
			{children}
		</div>
	);
}
