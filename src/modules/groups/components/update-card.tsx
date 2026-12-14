// The leader's update on a group page (docs/07 § 89): a coral card first
// in the group ("No group this Tuesday"). The group's own leaders post,
// change or remove it here; posting also sends it to the group chat (and
// so the app alert).

import { Megaphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	clearGroupUpdateFormAction,
	postGroupUpdateFormAction,
} from "../update-actions";
import {
	addDaysKey,
	type GroupUpdate,
	UPDATE_MAX_DAYS,
	UPDATE_MAX_LENGTH,
} from "../update-rules";
import { ConfirmSubmit } from "./confirm-submit";

function UpdateForm({
	groupId,
	text,
	todayKey,
	until,
}: {
	groupId: string;
	text: string;
	todayKey: string;
	until: string;
}) {
	return (
		<form action={postGroupUpdateFormAction} className="flex flex-col gap-3">
			<input type="hidden" name="groupId" value={groupId} />
			<div className="flex flex-col gap-1 text-sm">
				<label htmlFor="update-text" className="font-semibold">
					Update
				</label>
				<textarea
					id="update-text"
					name="text"
					required
					rows={2}
					maxLength={UPDATE_MAX_LENGTH}
					defaultValue={text}
					placeholder="No group this Tuesday — see you next week!"
					className="min-h-12 resize-y rounded-2xl border border-input bg-background px-3 py-2 text-base text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
				/>
			</div>
			<div className="flex flex-col gap-1 text-sm">
				<label htmlFor="update-until" className="font-semibold">
					Show it until
				</label>
				<input
					id="update-until"
					name="until"
					type="date"
					required
					min={todayKey}
					max={addDaysKey(todayKey, UPDATE_MAX_DAYS)}
					defaultValue={until}
					className="h-11 w-fit rounded-xl border border-input bg-background px-3 text-base text-foreground"
				/>
				<span className="text-xs opacity-80">
					It goes away on its own after this day.
				</span>
			</div>
			<p className="text-xs opacity-80">
				Everyone in the group gets an app alert, and it shows in the chat.
			</p>
			<div>
				<Button type="submit">Post update</Button>
			</div>
		</form>
	);
}

export function UpdateCard({
	groupId,
	update,
	postedAgo,
	untilLabel,
	canPost,
	todayKey,
	suggestedUntil,
}: {
	groupId: string;
	update: GroupUpdate | null;
	postedAgo: string | null;
	untilLabel: string | null;
	canPost: boolean;
	todayKey: string;
	suggestedUntil: string;
}) {
	if (!update) {
		if (!canPost) return null;
		return (
			<section
				id="update"
				className="scroll-mt-24 rounded-[1.5rem] border-2 border-hc-coral/40 border-dashed p-5"
			>
				<details>
					<summary className="flex cursor-pointer list-none items-center gap-3">
						<span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-hc-coral/15 text-[#b5452d] dark:text-hc-coral">
							<Megaphone className="size-5" aria-hidden />
						</span>
						<span>
							<span className="block font-extrabold font-heading text-lg">
								Post an update
							</span>
							<span className="block text-muted-foreground text-sm">
								A change of plans? It shows first for everyone.
							</span>
						</span>
					</summary>
					<div className="mt-4">
						<UpdateForm
							groupId={groupId}
							text=""
							todayKey={todayKey}
							until={suggestedUntil}
						/>
					</div>
				</details>
			</section>
		);
	}
	return (
		<section
			id="update"
			aria-label="Update from the leader"
			className="scroll-mt-24 rounded-[1.5rem] bg-gradient-to-br from-hc-coral to-[#c4472d] p-5 text-white shadow-lg"
		>
			<p className="flex items-center gap-2 font-bold text-sm text-white/90">
				<Megaphone className="size-4 shrink-0" aria-hidden />
				<span>
					Update{update.byName ? ` from ${update.byName}` : ""}
					{postedAgo ? ` · ${postedAgo}` : ""}
				</span>
			</p>
			<p className="mt-2 whitespace-pre-wrap font-bold font-heading text-xl leading-snug">
				{update.text}
			</p>
			{canPost ? (
				<div className="mt-4 flex flex-col gap-3 border-white/25 border-t pt-3">
					<p className="text-sm text-white/85">Showing until {untilLabel}</p>
					<div className="flex flex-wrap gap-2">
						<details className="w-full">
							<summary className="inline-flex h-11 cursor-pointer list-none items-center rounded-full bg-white px-5 font-bold text-[#b5452d] text-sm">
								Change update
							</summary>
							<div className="mt-3 rounded-2xl bg-white p-4 text-foreground dark:bg-card">
								<UpdateForm
									groupId={groupId}
									text={update.text}
									todayKey={todayKey}
									until={update.until}
								/>
							</div>
						</details>
						<form action={clearGroupUpdateFormAction}>
							<input type="hidden" name="groupId" value={groupId} />
							<ConfirmSubmit
								message="Take down this update?"
								size="default"
								className="bg-white/15 text-white ring-1 ring-white/40 hover:bg-white/25 hover:text-white"
							>
								Take it down
							</ConfirmSubmit>
						</form>
					</div>
				</div>
			) : null}
		</section>
	);
}
