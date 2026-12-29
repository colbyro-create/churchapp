// Group sessions UI (docs/07 § 141): the session strip (both apps) and the
// members app "Keep my spot" card.

import {
	CalendarPlus,
	CalendarRange,
	Check,
	Send,
	UserPlus,
} from "lucide-react";
import {
	addSessionMeetingsFormAction,
	invitePastMembersFormAction,
	keepMySpotFormAction,
	remindSessionSpotsFormAction,
	setGroupSessionsFormAction,
} from "../session-actions";
import { dayLabel, sessionRangeLabel } from "../session-rules";
import type {
	GroupSessionPanel,
	MySessionPrompt,
	SessionBanner,
} from "../sessions";

const short = (key: string) => dayLabel(key).replace(/^\w+, /, "");

/** One line: where the church's groups are right now. Hidden with no sessions. */
export function SessionStrip({
	banner,
	tone = "warm",
}: {
	banner: SessionBanner;
	tone?: "warm" | "leader";
}) {
	const { current, next } = banner;
	if (!current && !next) return null;
	const box =
		tone === "warm"
			? "hc-card flex items-center gap-3 p-4"
			: "flex items-center gap-3 rounded-3xl border border-border bg-card p-4";
	const pct = current ? Math.round((current.week / current.weeks) * 100) : 0;
	return (
		<section aria-label="Group sessions" className={box}>
			<span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-hc-teal-dark text-white">
				<CalendarRange className="size-5" aria-hidden />
			</span>
			<div className="min-w-0 flex-1">
				{current ? (
					<>
						<p className="font-bold font-heading leading-tight">
							{current.name} · Week {current.week} of {current.weeks}
						</p>
						<div
							className="mt-1.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-muted"
							role="progressbar"
							aria-valuemin={1}
							aria-valuemax={current.weeks}
							aria-valuenow={current.week}
							aria-label={`Week ${current.week} of ${current.weeks}`}
						>
							<div
								className="h-full rounded-full bg-hc-teal"
								style={{ width: `${pct}%` }}
							/>
						</div>
						<p className="mt-1 text-muted-foreground text-sm">
							Ends {short(current.endsOn)}
							{next ? ` · ${next.name} start ${short(next.startsOn)}` : ""}
						</p>
					</>
				) : next ? (
					<>
						<p className="font-bold font-heading leading-tight">
							{next.name} start {dayLabel(next.startsOn)}
						</p>
						<p className="text-muted-foreground text-sm">
							{sessionRangeLabel(next)} · join any time during the session
						</p>
					</>
				) : null}
			</div>
		</section>
	);
}

/** "Spring Groups start Mar 28 — keep your spot?" (members app). */
export function KeepSpotCard({
	prompt,
	back,
}: {
	prompt: MySessionPrompt;
	back: string;
}) {
	const waiting = prompt.people.filter((p) => !p.kept);
	const solo = prompt.people.length === 1;
	if (waiting.length === 0) {
		return (
			<div className="hc-card flex items-center gap-3 p-4">
				<span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-hc-teal-dark text-white">
					<Check className="size-5" aria-hidden />
				</span>
				<p className="text-sm">
					<span className="font-bold">
						{solo ? "Your spot is kept" : "Spots kept"}
					</span>{" "}
					in {prompt.groupName} for {prompt.session.name} (starts{" "}
					{short(prompt.session.startsOn)}).
				</p>
			</div>
		);
	}
	return (
		<form
			action={keepMySpotFormAction}
			className="flex flex-col gap-3 rounded-3xl bg-hc-coral p-5 text-white shadow-sm"
		>
			<input type="hidden" name="groupId" value={prompt.groupId} />
			<input type="hidden" name="sessionId" value={prompt.session.id} />
			<input type="hidden" name="back" value={back} />
			<div>
				<p className="font-semibold text-sm text-white/85">
					{prompt.session.name} start {dayLabel(prompt.session.startsOn)}
				</p>
				<p className="font-extrabold font-heading text-xl leading-tight">
					Keep {solo && prompt.people[0].isMe ? "your" : "a"} spot in{" "}
					{prompt.groupName}?
				</p>
			</div>
			{solo ? (
				<input type="hidden" name="personId" value={prompt.people[0].id} />
			) : (
				<fieldset className="flex flex-col gap-1.5">
					<legend className="sr-only">Who&rsquo;s coming back</legend>
					{prompt.people.map((p) => (
						<label key={p.id} className="flex min-h-11 items-center gap-3">
							<input
								type="checkbox"
								name="personId"
								value={p.id}
								defaultChecked={!p.kept}
								disabled={p.kept}
								className="size-5 accent-white"
							/>
							<span className="font-semibold">
								{p.isMe ? "Me" : p.name}
								{p.kept ? " · kept" : ""}
							</span>
						</label>
					))}
				</fieldset>
			)}
			<div className="flex flex-wrap items-center gap-3">
				<button
					type="submit"
					className="inline-flex h-12 items-center rounded-full bg-white px-6 font-bold font-heading text-[#9a3b26]"
				>
					Yes, I&rsquo;m in
				</button>
				<span className="text-sm text-white/85">
					Not sure yet? You can still join any time during the session.
				</span>
			</div>
		</form>
	);
}

/** Chip for Find a group cards. */
export function sessionChipFor(
	groupSessions: Set<string> | undefined,
	banner: SessionBanner,
): { label: string; muted?: boolean } | null {
	if (!groupSessions || groupSessions.size === 0 || !banner.focus) return null;
	if (groupSessions.has(banner.focus.id)) return { label: banner.focus.name };
	return { label: "Not meeting this session", muted: true };
}

/**
 * A group's sessions (leaders): which sessions it meets in, who has kept
 * their spot for the next one, and past members to invite back.
 * `canTick` = may change which sessions (leader app Settings).
 */
export function GroupSessionsPanel({
	groupId,
	panel,
	back,
	tone = "leader",
	canTick,
}: {
	groupId: string;
	panel: GroupSessionPanel;
	back: string;
	tone?: "leader" | "warm";
	canTick: boolean;
}) {
	if (panel.isPrayerGroup) return null;
	const box =
		tone === "warm"
			? "hc-card flex flex-col gap-4 p-5"
			: "flex flex-col gap-4 rounded-3xl border border-border bg-card p-5";
	const meeting = panel.sessions.filter((s) => s.meets);
	const btn =
		"inline-flex h-11 items-center gap-2 rounded-full border border-border bg-background px-5 font-semibold text-sm hover:bg-muted";
	return (
		<section aria-labelledby={`sessions-${groupId}`} className={box}>
			<div>
				<h3
					id={`sessions-${groupId}`}
					className="font-bold font-heading text-lg"
				>
					Sessions
				</h3>
				<p className="text-muted-foreground text-sm">
					Members sign up for each session. Chat, resources and history stay
					with the group.
				</p>
			</div>

			{panel.sessions.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					No sessions set up yet
					{canTick ? " — add them under Groups → ⚙ → Sessions." : "."}
				</p>
			) : canTick ? (
				<form
					action={setGroupSessionsFormAction}
					className="flex flex-col gap-2"
				>
					<input type="hidden" name="groupId" value={groupId} />
					<input type="hidden" name="back" value={back} />
					<fieldset className="flex flex-col gap-1">
						<legend className="mb-1 font-semibold text-sm">
							Meets in these sessions
						</legend>
						{panel.sessions.map((s) => (
							<label key={s.id} className="flex min-h-11 items-center gap-3">
								<input
									type="checkbox"
									name="sessionId"
									value={s.id}
									defaultChecked={s.meets}
									className="size-5 accent-[#016E82]"
								/>
								<span>
									<span className="font-semibold">{s.name}</span>{" "}
									<span className="text-muted-foreground text-sm">
										{sessionRangeLabel(s)}
										{s.week ? ` · week ${s.week} of ${s.weeks} now` : ""}
									</span>
								</span>
							</label>
						))}
					</fieldset>
					<div>
						<button type="submit" className={btn}>
							Save sessions
						</button>
					</div>
				</form>
			) : meeting.length > 0 ? (
				<p className="text-sm">
					Meets in {meeting.map((s) => s.name).join(", ")}.
				</p>
			) : (
				<p className="text-muted-foreground text-sm">Not in any session.</p>
			)}

			{panel.signup ? (
				<div className="flex flex-col gap-2 rounded-2xl bg-hc-sun/25 p-4">
					<p className="font-bold font-heading">
						{`${panel.signup.sessionName}: ${panel.signup.kept} kept their spot · ${panel.signup.waiting} haven’t answered`}
					</p>
					{panel.signup.waiting > 0 ? (
						<p className="text-sm">
							{[
								...panel.signup.waitingNames,
								...(panel.signup.waitingChildren
									? [
											`${panel.signup.waitingChildren} ${panel.signup.waitingChildren === 1 ? "student" : "students"}`,
										]
									: []),
							].join(", ")}
						</p>
					) : null}
					{panel.signup.waiting > 0 ? (
						<form action={remindSessionSpotsFormAction}>
							<input type="hidden" name="groupId" value={groupId} />
							<input
								type="hidden"
								name="sessionId"
								value={panel.signup.sessionId}
							/>
							<input type="hidden" name="back" value={back} />
							<button type="submit" className={btn}>
								<Send className="size-4" aria-hidden /> Send a reminder
							</button>
						</form>
					) : null}
					<p className="text-muted-foreground text-xs">
						Anyone who hasn&rsquo;t answered moves to Past members when the
						session starts. They can still join again any time.
					</p>
				</div>
			) : null}

			{meeting.length > 0 && panel.hasSchedule ? (
				<div className="flex flex-wrap gap-2">
					{meeting
						.filter((s) => s.status !== "done")
						.slice(0, 2)
						.map((s) => (
							<form key={s.id} action={addSessionMeetingsFormAction}>
								<input type="hidden" name="groupId" value={groupId} />
								<input type="hidden" name="sessionId" value={s.id} />
								<input type="hidden" name="back" value={back} />
								<button type="submit" className={btn}>
									<CalendarPlus className="size-4" aria-hidden />
									{s.meetingCount > 0
										? `${s.name}: ${s.meetingCount} meetings · add any missing`
										: `Add ${s.name} meetings to Events`}
								</button>
							</form>
						))}
				</div>
			) : meeting.length > 0 ? (
				<p className="text-muted-foreground text-sm">
					Set the meeting day and time to add this session&rsquo;s weekly
					meetings.
				</p>
			) : null}

			<div className="flex flex-col gap-2 border-border border-t pt-4">
				<p className="font-semibold">
					Past members{panel.past.total ? ` (${panel.past.total})` : ""}
				</p>
				{panel.past.total === 0 ? (
					<p className="text-muted-foreground text-sm">
						People who were in the group in an earlier session show here.
					</p>
				) : (
					<>
						<p className="text-sm">
							{[
								...panel.past.names.slice(0, 12),
								...(panel.past.names.length > 12
									? [`${panel.past.names.length - 12} more`]
									: []),
								...(panel.past.children
									? [
											`${panel.past.children} ${panel.past.children === 1 ? "student" : "students"}`,
										]
									: []),
							].join(", ")}
						</p>
						{meeting.some((s) => s.status !== "done") ? (
							meeting.find((s) => s.status !== "done")?.pastInvitedAt ? (
								<p className="text-muted-foreground text-sm">
									Invited back for{" "}
									{meeting.find((s) => s.status !== "done")?.name}.
								</p>
							) : (
								<form action={invitePastMembersFormAction}>
									<input type="hidden" name="groupId" value={groupId} />
									<input type="hidden" name="back" value={back} />
									<button type="submit" className={btn}>
										<UserPlus className="size-4" aria-hidden /> Invite them back
									</button>
								</form>
							)
						) : null}
					</>
				)}
			</div>
		</section>
	);
}
