"use client";

// "Send a message" (docs/07 § 115): title + message, who it's for, how
// (app notification / email), an optional attachment, now or later. Shows
// how many people it will reach before you send, and a phone preview.

import { BellRing, Mail, Send } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { HcMark } from "@/components/brand/hc-mark";
import { Button } from "@/components/ui/button";
import {
	previewAudienceAction,
	type SendFormState,
	sendChurchMessageFormAction,
} from "../actions";
import type { ComposerChoices } from "../queries";
import {
	ATTACH_LABEL,
	type AttachKind,
	AUDIENCE_LABEL,
	type Audience,
	BODY_MAX,
	TITLE_MAX,
} from "../rules";

const input =
	"h-11 w-full rounded-xl border border-input bg-transparent px-3 text-base";
const box = "flex flex-col gap-3 rounded-3xl border border-border bg-card p-5";

type Preview = {
	people: number;
	withApp: number;
	withEmail: number;
	children: number;
};

export function MessageComposer({
	choices,
	pushOn,
	emailOn,
}: {
	choices: ComposerChoices;
	/** App notifications are set up (VAPID keys). */
	pushOn: boolean;
	/** Email is set up (Resend key). */
	emailOn: boolean;
}) {
	const [state, action, pending] = useActionState<SendFormState, FormData>(
		sendChurchMessageFormAction,
		{ attempt: 0 },
	);
	const [title, setTitle] = useState("");
	const [body, setBody] = useState("");
	const [audience, setAudience] = useState<Audience>("everyone");
	const [audienceId, setAudienceId] = useState("");
	const [attachKind, setAttachKind] = useState<AttachKind>("none");
	const [byPush, setByPush] = useState(true);
	const [byEmail, setByEmail] = useState(false);
	const [when, setWhen] = useState<"now" | "later">("now");
	const [preview, setPreview] = useState<Preview | null>(null);

	const audienceChoices: Record<
		Exclude<Audience, "everyone">,
		typeof choices.lists
	> = {
		list: choices.lists,
		group: choices.groups,
		team: choices.teams,
		registration: choices.registrations,
	};
	const attachChoices: Record<
		Exclude<AttachKind, "none">,
		typeof choices.pages
	> = {
		page: choices.pages,
		event: choices.events,
		registration: choices.registrations,
		sermon: choices.sermons,
	};

	useEffect(() => {
		let live = true;
		setPreview(null);
		if (audience !== "everyone" && !audienceId) return;
		previewAudienceAction({ audience, audienceId, byEmail }).then((r) => {
			if (live && r.ok) setPreview(r.data);
		});
		return () => {
			live = false;
		};
	}, [audience, audienceId, byEmail]);

	return (
		<form
			action={action}
			className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]"
		>
			<div className="flex min-w-0 flex-col gap-5">
				{state.error ? (
					<p
						role="alert"
						className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
					>
						{state.error}
					</p>
				) : null}
				<section className={box}>
					<h2 className="font-bold font-heading text-lg">1. Message</h2>
					<label className="flex flex-col gap-1 text-sm">
						<span className="font-semibold">Title</span>
						<input
							name="title"
							required
							maxLength={TITLE_MAX}
							value={title}
							onChange={(e) => setTitle(e.target.value)}
							placeholder="Christmas Eve services"
							className={input}
						/>
					</label>
					<label className="flex flex-col gap-1 text-sm">
						<span className="font-semibold">Message</span>
						<textarea
							name="body"
							required
							rows={5}
							maxLength={BODY_MAX}
							value={body}
							onChange={(e) => setBody(e.target.value)}
							placeholder="Join us at 4 PM and 6 PM. Bring a friend!"
							className="rounded-xl border border-input bg-transparent px-3 py-2 text-base"
						/>
						<span className="text-muted-foreground text-xs">
							{body.length}/{BODY_MAX}. The app notification shows the first
							line or two; the full message opens when they tap it.
						</span>
					</label>
				</section>

				<section className={box}>
					<h2 className="font-bold font-heading text-lg">2. Who it's for</h2>
					<input type="hidden" name="audience" value={audience} />
					<div className="flex flex-wrap gap-2">
						{(Object.keys(AUDIENCE_LABEL) as Audience[]).map((a) => (
							<button
								key={a}
								type="button"
								onClick={() => {
									setAudience(a);
									setAudienceId("");
								}}
								aria-pressed={audience === a}
								className={`min-h-11 rounded-full border px-4 font-semibold text-sm ${audience === a ? "border-transparent bg-hc-teal-dark text-white dark:bg-hc-teal dark:text-hc-deep" : "border-border hover:bg-muted"}`}
							>
								{AUDIENCE_LABEL[a]}
							</button>
						))}
					</div>
					{audience !== "everyone" ? (
						<label className="flex flex-col gap-1 text-sm">
							<span className="font-semibold">Which one</span>
							<select
								name="audienceId"
								required
								value={audienceId}
								onChange={(e) => setAudienceId(e.target.value)}
								className={input}
							>
								<option value="">Pick one…</option>
								{audienceChoices[audience].map((c) => (
									<option key={c.id} value={c.id}>
										{c.label}
									</option>
								))}
							</select>
						</label>
					) : null}
					<p className="rounded-2xl bg-muted p-3 text-sm" aria-live="polite">
						{preview ? (
							<>
								<strong>
									{preview.people} {preview.people === 1 ? "person" : "people"}
								</strong>
								{" · "}
								{preview.withApp} with the app
								{byEmail ? ` · ${preview.withEmail} by email` : ""}
								{preview.children
									? ` · ${preview.children} ${preview.children === 1 ? "child" : "children"} left out${audience === "everyone" || audience === "list" ? "" : " (their parents get it)"}`
									: ""}
							</>
						) : audience !== "everyone" && !audienceId ? (
							"Pick one to see how many people it reaches."
						) : (
							"Counting…"
						)}
					</p>
					<p className="text-muted-foreground text-xs">
						Children (18 and under) never get these. Everyone it goes to sees it
						under Notifications in the members app.
					</p>
				</section>

				<section className={box}>
					<h2 className="font-bold font-heading text-lg">3. How to send it</h2>
					<label className="flex min-h-11 items-center gap-3">
						<input
							type="checkbox"
							name="byPush"
							checked={byPush}
							onChange={(e) => setByPush(e.target.checked)}
							className="size-5"
						/>
						<BellRing className="size-5 text-hc-accent" aria-hidden />
						<span>
							App notification
							{pushOn ? null : (
								<span className="block text-muted-foreground text-xs">
									Notifications aren't set up yet (Settings → Notifications). It
									still shows in the app under Notifications.
								</span>
							)}
						</span>
					</label>
					<label className="flex min-h-11 items-center gap-3">
						<input
							type="checkbox"
							name="byEmail"
							checked={byEmail}
							disabled={!emailOn}
							onChange={(e) => setByEmail(e.target.checked)}
							className="size-5"
						/>
						<Mail className="size-5 text-hc-accent" aria-hidden />
						<span>
							Email
							<span className="block text-muted-foreground text-xs">
								{emailOn
									? "One per address; skips people who turned church emails off."
									: "Email isn't set up yet (needs the Resend key in Vercel)."}
							</span>
						</span>
					</label>
				</section>

				<section className={box}>
					<h2 className="font-bold font-heading text-lg">
						4. Attach something (optional)
					</h2>
					<label className="flex flex-col gap-1 text-sm">
						<span className="font-semibold">Button that opens</span>
						<select
							name="attachKind"
							value={attachKind}
							onChange={(e) => setAttachKind(e.target.value as AttachKind)}
							className={input}
						>
							{(Object.keys(ATTACH_LABEL) as AttachKind[]).map((k) => (
								<option key={k} value={k}>
									{ATTACH_LABEL[k]}
								</option>
							))}
						</select>
					</label>
					{attachKind !== "none" ? (
						<label className="flex flex-col gap-1 text-sm">
							<span className="font-semibold">Which one</span>
							<select name="attachId" required className={input}>
								<option value="">Pick one…</option>
								{attachChoices[attachKind].map((c) => (
									<option key={c.id} value={c.id}>
										{c.label}
									</option>
								))}
							</select>
						</label>
					) : null}
				</section>

				<section className={box}>
					<h2 className="font-bold font-heading text-lg">5. When</h2>
					<input type="hidden" name="when" value={when} />
					<div className="flex flex-wrap gap-2">
						{(["now", "later"] as const).map((w) => (
							<button
								key={w}
								type="button"
								onClick={() => setWhen(w)}
								aria-pressed={when === w}
								className={`min-h-11 rounded-full border px-4 font-semibold text-sm ${when === w ? "border-transparent bg-hc-teal-dark text-white dark:bg-hc-teal dark:text-hc-deep" : "border-border hover:bg-muted"}`}
							>
								{w === "now" ? "Send now" : "Schedule"}
							</button>
						))}
					</div>
					{when === "later" ? (
						<label className="flex flex-col gap-1 text-sm">
							<span className="font-semibold">Date and time (church time)</span>
							<input
								type="datetime-local"
								name="sendAtLocal"
								required
								className={input}
							/>
							<span className="text-muted-foreground text-xs">
								It goes out within a few minutes of that time while people are
								using the app, and at the latest at the 8 AM morning run.
							</span>
						</label>
					) : null}
				</section>

				<div>
					<Button type="submit" size="lg" disabled={pending}>
						<Send className="size-5" aria-hidden />
						{pending
							? "Sending…"
							: when === "later"
								? "Schedule message"
								: `Send${preview ? ` to ${preview.people}` : ""}`}
					</Button>
				</div>
			</div>

			<aside className="lg:sticky lg:top-24 lg:self-start">
				<p className="pb-2 font-semibold text-muted-foreground text-sm">
					What people see
				</p>
				<div className="rounded-[2rem] bg-gradient-to-b from-hc-deep to-hc-teal-dark p-4">
					<div className="flex gap-3 rounded-2xl bg-white/90 p-3 text-black shadow-lg backdrop-blur">
						<span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-hc-teal text-white">
							<HcMark className="size-5" title="" />
						</span>
						<span className="flex min-w-0 flex-col">
							<span className="truncate font-semibold text-sm">
								{title || "Your title"}
							</span>
							<span className="line-clamp-2 text-xs">
								{body || "Your message shows here."}
							</span>
						</span>
					</div>
				</div>
			</aside>
		</form>
	);
}
