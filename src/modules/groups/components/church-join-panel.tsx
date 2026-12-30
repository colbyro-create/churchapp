// Name panel for Heart City Prayer (docs/07 §§ 49–50, 160): accounts with
// no church record yet type their name (Visitor record) and then take part.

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
				Tell us who you are to take part
			</p>
			<p className="text-muted-foreground text-sm">
				Then you&rsquo;ll see everyone&rsquo;s prayer requests, can share your
				own and let people know you&rsquo;re praying.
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
					Continue
				</button>
			</form>
		</section>
	);
}
