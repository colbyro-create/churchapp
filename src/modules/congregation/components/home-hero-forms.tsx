"use client";

// Leader app → Settings → Home picture (docs/07 § 90): the photo (cropped
// on the device like other pictures) and the short silent video (sent
// straight to private storage with a signed link, then checked).

import { Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { WideImagePicker } from "@/components/media/wide-image-picker";
import { Button } from "@/components/ui/button";
import {
	removeHomePhotoAction,
	removeHomeVideoAction,
	saveHomeVideoAction,
	setHomeFocusAction,
	startHomeVideoUploadAction,
	uploadHomePhotoAction,
} from "../home-actions";
import { checkHeroVideo, HERO_VIDEO_ACCEPT } from "../home-rules";

export function HomePhotoPicker({ hasImage }: { hasImage: boolean }) {
	return (
		<WideImagePicker
			id="main"
			idField="id"
			hasImage={hasImage}
			keepWhole
			note="Then tap the part that should always show."
			upload={uploadHomePhotoAction}
			remove={removeHomePhotoAction}
		/>
	);
}

export function HomeVideoPicker({ hasVideo }: { hasVideo: boolean }) {
	const router = useRouter();
	const [pending, start] = useTransition();
	const [message, setMessage] = useState<string | null>(null);
	const [progress, setProgress] = useState<string | null>(null);

	function onFile(file: File | undefined) {
		if (!file) return;
		setMessage(null);
		const check = checkHeroVideo(file.name, file.size);
		if (!check.ok) {
			setMessage(check.message);
			return;
		}
		start(async () => {
			setProgress("Getting ready…");
			const started = await startHomeVideoUploadAction({
				fileName: file.name,
				size: file.size,
			});
			if (!started.ok) {
				setProgress(null);
				setMessage(started.error.message);
				return;
			}
			setProgress("Uploading… keep this page open.");
			const put = await fetch(started.data.uploadUrl, {
				method: "PUT",
				headers: { "Content-Type": started.data.contentType },
				body: file,
			}).catch(() => null);
			if (!put?.ok) {
				setProgress(null);
				setMessage(
					"The upload didn't finish. Check your connection and try again.",
				);
				return;
			}
			const saved = await saveHomeVideoAction({ key: started.data.key });
			setProgress(null);
			if (!saved.ok) setMessage(saved.error.message);
			else router.refresh();
		});
	}

	return (
		<div className="flex flex-col gap-2">
			<div className="flex flex-wrap gap-2">
				<label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full bg-primary px-5 font-semibold text-primary-foreground text-sm has-[input:disabled]:opacity-50">
					<Upload className="size-4" aria-hidden="true" />
					{hasVideo ? "Change video" : "Choose a video"}
					<input
						type="file"
						accept={HERO_VIDEO_ACCEPT}
						className="sr-only"
						disabled={pending}
						onChange={(e) => {
							onFile(e.currentTarget.files?.[0]);
							e.currentTarget.value = "";
						}}
					/>
				</label>
				{hasVideo ? (
					<Button
						type="button"
						variant="outline"
						disabled={pending}
						onClick={() =>
							start(async () => {
								const r = await removeHomeVideoAction();
								if (!r.ok) setMessage(r.error.message);
								else router.refresh();
							})
						}
					>
						Remove video
					</Button>
				) : null}
			</div>
			{progress ? (
				<p className="text-muted-foreground text-sm" aria-live="polite">
					{progress}
				</p>
			) : null}
			{message ? (
				<p role="alert" className="text-destructive text-sm">
					{message}
				</p>
			) : null}
			<p className="text-muted-foreground text-xs">
				MP4 or MOV, 10–20 seconds, under 30 MB. It always plays with no sound
				and loops. Phones set to reduce motion or save data see the photo
				instead.
			</p>
		</div>
	);
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/**
 * Choose what shows (docs/07 § 106): the card is a different shape on a
 * phone and a computer, so it crops the picture. Tap or drag on the whole
 * picture to pick the spot that must stay in view (a face, say); the two
 * previews show the card's real shapes.
 */
export function HomeFocusPicker({
	imageUrl,
	initial,
}: {
	imageUrl: string;
	initial: { x: number; y: number };
}) {
	const router = useRouter();
	const [focus, setFocus] = useState(initial);
	const [dragging, setDragging] = useState(false);
	const [pending, start] = useTransition();
	const [message, setMessage] = useState<string | null>(null);
	const changed = focus.x !== initial.x || focus.y !== initial.y;
	const position = { objectPosition: `${focus.x}% ${focus.y}%` };

	function place(e: React.PointerEvent<HTMLDivElement>) {
		const r = e.currentTarget.getBoundingClientRect();
		setFocus({
			x: clamp(((e.clientX - r.left) / r.width) * 100),
			y: clamp(((e.clientY - r.top) / r.height) * 100),
		});
		setMessage(null);
	}

	function nudge(e: React.KeyboardEvent<HTMLDivElement>) {
		const step = e.shiftKey ? 10 : 2;
		const moves: Record<string, [number, number]> = {
			ArrowLeft: [-step, 0],
			ArrowRight: [step, 0],
			ArrowUp: [0, -step],
			ArrowDown: [0, step],
		};
		const m = moves[e.key];
		if (!m) return;
		e.preventDefault();
		setFocus((f) => ({ x: clamp(f.x + m[0]), y: clamp(f.y + m[1]) }));
	}

	return (
		<div className="flex flex-col gap-4">
			<div>
				<h3 className="font-bold font-heading text-lg">Choose what shows</h3>
				<p className="text-muted-foreground text-sm">
					Tap the part that must always show, like a face. The previews below
					show how the card looks.
				</p>
			</div>
			<div
				role="slider"
				tabIndex={0}
				aria-label="Spot to keep in view. Arrow keys move it."
				aria-valuetext={`${focus.x}% from the left, ${focus.y}% from the top`}
				aria-valuenow={focus.x}
				className="relative mx-auto w-fit max-w-full cursor-crosshair touch-none select-none overflow-hidden rounded-2xl bg-black focus-visible:outline-2 focus-visible:outline-primary"
				onPointerDown={(e) => {
					e.currentTarget.setPointerCapture(e.pointerId);
					setDragging(true);
					place(e);
				}}
				onPointerMove={(e) => {
					if (dragging) place(e);
				}}
				onPointerUp={() => setDragging(false)}
				onPointerCancel={() => setDragging(false)}
				onKeyDown={nudge}
			>
				{/* biome-ignore lint/performance/noImgElement: short-lived signed storage link. */}
				<img
					src={imageUrl}
					alt="Home background, uncropped"
					draggable={false}
					className="block max-h-[28rem] w-auto max-w-full"
				/>
				<span
					aria-hidden="true"
					className="pointer-events-none absolute size-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white shadow-[0_0_0_2px_rgba(0,0,0,0.5)]"
					style={{ left: `${focus.x}%`, top: `${focus.y}%` }}
				/>
			</div>

			<div className="flex flex-wrap items-end gap-4">
				<figure className="flex flex-col gap-1">
					<div className="relative h-44 w-[11.5rem] overflow-hidden rounded-2xl bg-black">
						{/* biome-ignore lint/performance/noImgElement: preview of the same picture. */}
						<img
							src={imageUrl}
							alt=""
							className="absolute inset-0 size-full object-cover"
							style={position}
						/>
					</div>
					<figcaption className="text-muted-foreground text-sm">
						Phone
					</figcaption>
				</figure>
				<figure className="flex min-w-0 flex-1 flex-col gap-1">
					<div className="relative aspect-[3/1] w-full min-w-48 overflow-hidden rounded-2xl bg-black">
						{/* biome-ignore lint/performance/noImgElement: preview of the same picture. */}
						<img
							src={imageUrl}
							alt=""
							className="absolute inset-0 size-full object-cover"
							style={position}
						/>
					</div>
					<figcaption className="text-muted-foreground text-sm">
						iPad and computer
					</figcaption>
				</figure>
			</div>

			<div className="flex flex-wrap items-center gap-2">
				<Button
					type="button"
					disabled={pending || !changed}
					onClick={() =>
						start(async () => {
							const r = await setHomeFocusAction(focus);
							if (!r.ok) setMessage(r.error.message);
							else {
								setMessage("Saved.");
								router.refresh();
							}
						})
					}
				>
					{pending ? "Saving…" : "Save"}
				</Button>
				<Button
					type="button"
					variant="outline"
					disabled={pending || (focus.x === 50 && focus.y === 50)}
					onClick={() => setFocus({ x: 50, y: 50 })}
				>
					Back to the middle
				</Button>
				{message ? (
					<p className="text-sm" aria-live="polite">
						{message}
					</p>
				) : null}
			</div>
		</div>
	);
}
