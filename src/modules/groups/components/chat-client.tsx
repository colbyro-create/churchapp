"use client";

// Group chat client bits (docs/07 § 42): the message box, and a quiet
// refresh every 15 seconds while the page is open, so new messages show
// up without reloading.

import { ChartBar, ImagePlus, Plus, SendHorizontal, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { type ChatFormState, postMessageFormAction } from "../chat-actions";
import {
	createPollFormAction,
	type PollFormState,
	startChatPhotoAction,
} from "../chat-extras-actions";
import {
	MAX_MESSAGE_LENGTH,
	POLL_MAX_OPTIONS,
	POLL_MIN_OPTIONS,
	POLL_OPTION_MAX,
	POLL_QUESTION_MAX,
} from "../chat-rules";

/** Shrink a photo on the phone to a JPEG no wider/taller than 1600 px. */
async function shrinkPhoto(file: File): Promise<Blob> {
	const bitmap = await createImageBitmap(file);
	const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
	const canvas = document.createElement("canvas");
	canvas.width = Math.round(bitmap.width * scale);
	canvas.height = Math.round(bitmap.height * scale);
	canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
	return new Promise((resolve, reject) =>
		canvas.toBlob(
			(b) => (b ? resolve(b) : reject(new Error("no photo"))),
			"image/jpeg",
			0.85,
		),
	);
}

export function ChatComposer({
	groupId,
	scrollOnSend = true,
	photos = false,
	polls = true,
	placeholder = "Write a message…",
	sendLabel = "Send",
}: {
	groupId: string;
	/** Words in the empty box (Heart City Prayer asks for a request). */
	placeholder?: string;
	sendLabel?: string;
	/** The chat page jumps to the newest message; the group page stays put. */
	scrollOnSend?: boolean;
	/** Photo storage is set up (docs/07 § 115). */
	photos?: boolean;
	/** Offer "Poll" (docs/07 § 115). */
	polls?: boolean;
}) {
	const [state, action, pending] = useActionState<ChatFormState, FormData>(
		postMessageFormAction,
		{ attempt: 0 },
	);
	const [mode, setMode] = useState<"message" | "poll">("message");
	const [photo, setPhoto] = useState<{ key: string; preview: string } | null>(
		null,
	);
	const [photoBusy, setPhotoBusy] = useState(false);
	const [photoError, setPhotoError] = useState<string | null>(null);
	const form = useRef<HTMLFormElement>(null);
	const picker = useRef<HTMLInputElement>(null);
	useEffect(() => {
		if (state.sent) {
			form.current?.reset();
			setPhoto(null);
			if (scrollOnSend) window.scrollTo({ top: document.body.scrollHeight });
		}
	}, [state.sent, scrollOnSend]);

	async function pick(file: File | undefined) {
		if (!file) return;
		setPhotoError(null);
		setPhotoBusy(true);
		try {
			const blob = await shrinkPhoto(file);
			const start = await startChatPhotoAction({ groupId, size: blob.size });
			if (!start.ok) return setPhotoError(start.error.message);
			const put = await fetch(start.data.uploadUrl, {
				method: "PUT",
				headers: { "Content-Type": "image/jpeg" },
				body: blob,
			});
			if (!put.ok) return setPhotoError("The photo didn't upload. Try again.");
			setPhoto({ key: start.data.key, preview: URL.createObjectURL(blob) });
		} catch {
			setPhotoError("That photo couldn't be used. Try another one.");
		} finally {
			setPhotoBusy(false);
			if (picker.current) picker.current.value = "";
		}
	}

	if (mode === "poll") {
		return <PollComposer groupId={groupId} onDone={() => setMode("message")} />;
	}
	const error = photoError ?? state.error;
	return (
		<form ref={form} action={action} className="flex flex-col gap-2">
			<input type="hidden" name="groupId" value={groupId} />
			<input type="hidden" name="imageKey" value={photo?.key ?? ""} />
			{error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-2 text-destructive text-sm"
				>
					{error}
				</p>
			) : null}
			{photo ? (
				<div className="relative w-fit">
					{/* biome-ignore lint/performance/noImgElement: local preview */}
					<img
						src={photo.preview}
						alt="Ready to send"
						className="max-h-40 rounded-2xl object-cover"
					/>
					<button
						type="button"
						onClick={() => setPhoto(null)}
						aria-label="Remove photo"
						className="absolute top-1 right-1 flex size-9 items-center justify-center rounded-full bg-black/60 text-white"
					>
						<X className="size-4" aria-hidden />
					</button>
				</div>
			) : null}
			<div className="flex items-end gap-2">
				<label htmlFor={`chat-body-${groupId}`} className="sr-only">
					Message
				</label>
				<textarea
					id={`chat-body-${groupId}`}
					name="body"
					required={!photo}
					rows={2}
					maxLength={MAX_MESSAGE_LENGTH}
					placeholder={photo ? "Add a caption (optional)…" : placeholder}
					className="min-h-12 flex-1 resize-y rounded-2xl border border-input bg-transparent px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
					onKeyDown={(e) => {
						if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
							e.currentTarget.form?.requestSubmit();
						}
					}}
				/>
				<Button type="submit" disabled={pending || photoBusy} aria-label="Send">
					<SendHorizontal className="size-4" aria-hidden />
					<span className="hidden sm:inline">{sendLabel}</span>
				</Button>
			</div>
			{photos || polls ? (
				<div className="flex flex-wrap gap-2">
					{photos ? (
						<>
							<input
								ref={picker}
								type="file"
								accept="image/*"
								className="sr-only"
								id={`chat-photo-${groupId}`}
								onChange={(e) => pick(e.currentTarget.files?.[0])}
							/>
							<Button
								type="button"
								variant="outline"
								size="sm"
								disabled={photoBusy}
								onClick={() => picker.current?.click()}
							>
								<ImagePlus className="size-4" aria-hidden />
								{photoBusy ? "Adding photo…" : "Photo"}
							</Button>
						</>
					) : null}
					{polls ? (
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => setMode("poll")}
						>
							<ChartBar className="size-4" aria-hidden />
							Poll
						</Button>
					) : null}
				</div>
			) : null}
		</form>
	);
}

/** Ask a quick question with 2–6 answers. */
function PollComposer({
	groupId,
	onDone,
}: {
	groupId: string;
	onDone: () => void;
}) {
	const [state, action, pending] = useActionState<PollFormState, FormData>(
		createPollFormAction,
		{ attempt: 0 },
	);
	const [count, setCount] = useState(2);
	useEffect(() => {
		if (state.sent) onDone();
	}, [state.sent, onDone]);
	const input =
		"h-11 w-full rounded-xl border border-input bg-transparent px-3 text-sm";
	return (
		<form action={action} className="flex flex-col gap-3">
			<input type="hidden" name="groupId" value={groupId} />
			<p className="font-semibold">New poll</p>
			{state.error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-2 text-destructive text-sm"
				>
					{state.error}
				</p>
			) : null}
			<label className="flex flex-col gap-1 text-sm">
				<span>Question</span>
				<input
					name="question"
					required
					maxLength={POLL_QUESTION_MAX}
					placeholder="Which night works best?"
					className={input}
				/>
			</label>
			<fieldset className="flex flex-col gap-2 text-sm">
				<legend className="pb-1">Answers</legend>
				{Array.from({ length: count }, (_, i) => (
					<input
						// biome-ignore lint/suspicious/noArrayIndexKey: fixed list of boxes
						key={i}
						name="option"
						required={i < POLL_MIN_OPTIONS}
						maxLength={POLL_OPTION_MAX}
						aria-label={`Answer ${i + 1}`}
						placeholder={`Answer ${i + 1}`}
						className={input}
					/>
				))}
				{count < POLL_MAX_OPTIONS ? (
					<div>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => setCount((c) => c + 1)}
						>
							<Plus className="size-4" aria-hidden /> Add an answer
						</Button>
					</div>
				) : null}
			</fieldset>
			<label className="flex min-h-11 items-center gap-2 text-sm">
				<input type="checkbox" name="multiple" className="size-5" />
				People can pick more than one
			</label>
			<div className="flex flex-wrap gap-2">
				<Button type="submit" disabled={pending}>
					{pending ? "Posting…" : "Post poll"}
				</Button>
				<Button type="button" variant="outline" onClick={onDone}>
					Cancel
				</Button>
			</div>
		</form>
	);
}

/** Refresh the page every 15 s while it's visible (not while typing). */
export function ChatAutoRefresh() {
	const router = useRouter();
	useEffect(() => {
		const tick = () => {
			const typing =
				document.activeElement instanceof HTMLTextAreaElement &&
				document.activeElement.value.trim() !== "";
			if (document.visibilityState === "visible" && !typing) router.refresh();
		};
		const id = window.setInterval(tick, 15000);
		document.addEventListener("visibilitychange", tick);
		return () => {
			window.clearInterval(id);
			document.removeEventListener("visibilitychange", tick);
		};
	}, [router]);
	return null;
}
