// Set up (docs/07 §§ 97, 114, was Configuration § 56): six steps — Basics,
// Date & calendar, Tickets & prices, Questions, Messages, Publish — plus
// More options (add-ons, discounts, waivers, approval…) on
// the left with a tick and what's set, a small phone under
// them showing what members will see, and the current step's page on the
// right. Every older Configuration page lives inside one of the steps.

import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { signedImageUrl } from "@/lib/storage/image-url";
import {
	SetupNav,
	StepHeader,
	StepNext,
} from "@/modules/registrations/components/setup-nav";
import { SetupPreview } from "@/modules/registrations/components/setup-preview";
import { getSetupOverview } from "@/modules/registrations/setup-queries";
import { doneCount } from "@/modules/registrations/setup-rules";

export default async function SetupLayout({
	params,
	children,
}: {
	params: Promise<{ id: string }>;
	children: React.ReactNode;
}) {
	const user = await getCurrentUser();
	if (!can(user, "registration.manage")) notFound();
	const { id } = await params;
	const o = await getSetupOverview(user, id);
	if (!o) notFound();
	const base = `/registrations/${id}/configuration`;
	const imageUrl = await signedImageUrl(o.preview.imageKey);
	return (
		<div className="grid gap-5 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]">
			<aside className="flex min-w-0 flex-col gap-4">
				<div className="flex items-baseline justify-between gap-2">
					<p className="font-bold font-heading text-lg">Set up</p>
					<p className="text-muted-foreground text-sm">
						{doneCount(o.steps)} of {o.steps.length} done
					</p>
				</div>
				<SetupNav steps={o.steps} more={o.more} base={base} />
				<div className="hidden md:block md:pt-2">
					<SetupPreview
						p={o.preview}
						imageUrl={imageUrl}
						href={`/my/signups/${id}`}
					/>
				</div>
			</aside>
			<section className="flex min-w-0 flex-col gap-4 rounded-3xl border border-border bg-card p-4 sm:p-5">
				<StepHeader steps={o.steps} more={o.more} base={base} />
				{children}
				<StepNext steps={o.steps} base={base} />
			</section>
		</div>
	);
}
