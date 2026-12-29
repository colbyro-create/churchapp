// Choose every group that meets in one session at once (docs/07 § 141).

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { NotFoundError } from "@/lib/auth/errors";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { SessionGroupPicker } from "@/modules/groups/components/session-group-picker";
import { setSessionGroupsFormAction } from "@/modules/groups/session-actions";
import { sessionRangeLabel } from "@/modules/groups/session-rules";
import { getSessionGroupPicker } from "@/modules/groups/sessions";

export const metadata: Metadata = { title: "Choose groups" };
export const dynamic = "force-dynamic";

export default async function SessionGroupsPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "group.edit")) notFound();
	const { id } = await params;
	let data: Awaited<ReturnType<typeof getSessionGroupPicker>>;
	try {
		data = await getSessionGroupPicker(user, id);
	} catch (err) {
		if (err instanceof NotFoundError || (err as Error).name === "ZodError")
			notFound();
		throw err;
	}
	const { session, groups } = data;

	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/groups/sessions", label: "Sessions" }}
				title={`Groups in ${session.name}`}
				description={`${sessionRangeLabel(session)}. Tick every group that meets this session, then Save. Members of newly ticked groups get “Keep your spot?” when sign-ups are open.`}
			/>
			{groups.length === 0 ? (
				<p className="rounded-3xl border border-border bg-card p-8 text-center text-muted-foreground">
					No groups yet.
				</p>
			) : (
				<form action={setSessionGroupsFormAction}>
					<input type="hidden" name="sessionId" value={session.id} />
					<SessionGroupPicker groups={groups} />
				</form>
			)}
		</main>
	);
}
