// Join panel for the church-wide prayer group (docs/07 § 49–50, § 84),
// used on its group page and its chat. Adults with a church record join with
// one tap; accounts with no record yet type their name first.

import { joinChurchChatFormAction } from "@/modules/groups/chat-actions";

const INPUT =
	"h-12 w-full rounded-xl border border-border bg-background px-3.5 text-base outline-none focus:ring-2 focus:ring-ring";

export function ChurchJoinPanel({
	groupId,
	needsRecord,
	msg,
}: {
	groupId: string;
	needsRecord: boolean;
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
					<>
						<p className="text-sm">
							We don&rsquo;t have you in our church records yet — tell us your
							name so people know who&rsquo;s posting.
						</p>
						<div className="grid gap-3 sm:grid-cols-2">
							<label className="flex flex-col gap-1 font-semibold text-sm">
								First name
								<input
									name="firstName"
									required
									autoComplete="given-name"
									className={INPUT}
								/>
							</label>
							<label className="flex flex-col gap-1 font-semibold text-sm">
								Last name
								<input
									name="lastName"
									required
									autoComplete="family-name"
									className={INPUT}
								/>
							</label>
						</div>
						<label className="flex flex-col gap-1 font-semibold text-sm">
							Phone (optional)
							<input
								name="phone"
								type="tel"
								autoComplete="tel"
								className={INPUT}
							/>
						</label>
					</>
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
