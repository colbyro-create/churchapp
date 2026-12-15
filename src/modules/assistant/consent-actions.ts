"use server";

// Allow / Don't allow on /oauth/consent (docs/07 § 105).

import { redirect } from "next/navigation";
import { audit } from "@/lib/audit/log";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	answerConsent,
	authorizationIdSchema,
	getConsentRequest,
} from "./consent";

export async function answerConsentFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const parsed = authorizationIdSchema.safeParse(
		formData.get("authorizationId"),
	);
	if (!parsed.success) redirect("/oauth/consent?error=link");
	const id = parsed.data;
	// Only admins + staff may say yes; anyone may say no.
	const approve =
		formData.get("decision") === "allow" && can(user, "assistant.connect");
	const req = await getConsentRequest(id);
	if (req?.kind === "redirect") redirect(req.url);
	// It must be this person's own request.
	if (!req || req.authUserId !== user.authUserId) {
		redirect("/oauth/consent?error=link");
	}
	let next: string | null = null;
	try {
		next = await answerConsent(id, approve);
	} catch {
		redirect(`/oauth/consent?authorization_id=${id}&error=failed`);
	}
	await audit({
		actorUserId: user.id,
		action: approve ? "assistant.connected" : "assistant.declined",
		entityType: "User",
		entityId: user.id,
		metadata: { client: req.clientName },
	});
	redirect(next ?? "/");
}
