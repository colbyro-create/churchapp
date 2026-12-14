// Join panel for the church-wide prayer group (docs/07 § 49–50, § 84),
// used on its group page and its chat. Adults with a church record join with
// one tap; accounts with no record yet join as the name on their account
// (changeable).

import { joinChurchChatFormAction } from "@/modules/groups/chat-actions";
import { MyNameFields } from "@/modules/people/components/my-name-fields";

export function ChurchJoinPanel({
	groupId,
	needsRecord,
	firstName,
	lastName,
	msg,
}: {
	groupId: string;
	needsRecord: boolean;
	firstName: string;
	lastName: string;
	msg: string | null;
}) {
	return (
		<section className="hc-card flex flex-col gap-4 p-5">
			<p className="font-extrabold font-heading text-xl">
				Join to read and share prayer requests
			</p>
			<p className="text-muted-foreground text-sm">
				Once you join, you&rsquo;ll see everyone&rsquo;s messages, can post your
				own, and can turn on alerts. You can leave any time.
			</p>
			{msg ? (
				<p role="alert" className="font-semibold text-destructive text-sm">
					{msg}
				</p>
			) : null}
			<form action={joinChurchChatFormAction} className="flex flex-col gap-3">
				<input type="hidden" name="groupId" value={groupId} />
				{needsRecord ? (
					<MyNameFields firstName={firstName} lastName={lastName} />
				) : null}
				<button
					type="submit"
					className="inline-flex h-12 w-fit items-center rounded-full bg-primary px-6 font-bold font-heading text-primary-foreground transition hover:opacity-90"
				>
					Join the prayer group
				</button>
			</form>
		</section>
	);
}
