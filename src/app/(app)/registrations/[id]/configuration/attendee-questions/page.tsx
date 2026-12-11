// Configuration → Attendee questions (docs/07 § 56).

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { QuestionList } from "@/modules/registrations/components/question-list";
import { getRegistrationConfig } from "@/modules/registrations/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
	title: "Attendee questions · Registration",
};

export default async function QuestionsPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const r = await getRegistrationConfig(user, id);
	if (!r) notFound();
	return (
		<>
			<div>
				<h2 className="font-bold font-heading text-xl">Attendee questions</h2>
				<p className="text-muted-foreground text-sm">
					Asked for each person who registers — like T-shirt size or grade.
					Please don't ask for medical details here.
				</p>
			</div>
			<QuestionList
				registrationId={r.id}
				scope="attendee"
				questions={r.questions.filter((q) => q.scope === "attendee")}
			/>
		</>
	);
}
