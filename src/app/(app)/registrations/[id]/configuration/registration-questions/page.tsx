// Configuration → Registration questions (docs/07 § 56).

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { QuestionList } from "@/modules/registrations/components/question-list";
import { getRegistrationConfig } from "@/modules/registrations/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
	title: "Registration questions · Registration",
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
				<h2 className="font-bold font-heading text-xl">
					Registration questions
				</h2>
				<p className="text-muted-foreground text-sm">
					Asked once per registration, of the person filling it in — like an
					emergency contact or how they heard about it.
				</p>
			</div>
			<QuestionList
				registrationId={r.id}
				scope="registration"
				questions={r.questions.filter((q) => q.scope === "registration")}
			/>
		</>
	);
}
