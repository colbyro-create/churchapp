// Invite section (docs/07 § 111) for leader pages: heading, the card, or
// why there's no link yet (Private things are never shared by accident).
import { Lock } from "lucide-react";
import { getInvite } from "../links";
import { INVITE_KICKER, type InviteKind } from "../rules";
import { InviteCard } from "./invite-card";

export async function InviteSection({
	kind,
	id,
	title,
	detail,
	blocked,
	note,
	heading = "Invite",
}: {
	kind: InviteKind;
	id: string;
	title: string;
	detail?: string | null;
	/** Why it can't be shared yet (e.g. it's Private). */
	blocked?: string | null;
	/** Words under the heading: where the link takes people. */
	note?: string;
	heading?: string;
}) {
	return (
		<section className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-5">
			<div>
				<h2 className="font-extrabold font-heading text-lg">{heading}</h2>
				{note ? <p className="text-muted-foreground text-sm">{note}</p> : null}
			</div>
			{blocked ? (
				<p className="flex items-start gap-2 rounded-2xl bg-muted p-4 text-sm">
					<Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
					{blocked}
				</p>
			) : (
				<LeaderCard kind={kind} id={id} title={title} detail={detail} />
			)}
		</section>
	);
}

async function LeaderCard({
	kind,
	id,
	title,
	detail,
}: {
	kind: InviteKind;
	id: string;
	title: string;
	detail?: string | null;
}) {
	const { code: _code, ...inv } = await getInvite(kind, id);
	return (
		<InviteCard
			{...inv}
			title={title}
			kicker={INVITE_KICKER[kind]}
			detail={detail}
		/>
	);
}
