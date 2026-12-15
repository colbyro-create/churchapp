"use client";

// Choose → crop to a square → shrink to a small JPEG in the browser → upload.
// Re-drawing on a canvas also strips hidden photo data (like GPS location).

import { Camera, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import {
	removePersonPhotoAction,
	uploadPersonPhotoAction,
} from "../photo-actions";
import { MAX_PHOTO_BYTES, PHOTO_SIZE_PX } from "../photo-limits";

async function shrinkToJpeg(file: File): Promise<Blob> {
	const bitmap = await createImageBitmap(file);
	const side = Math.min(bitmap.width, bitmap.height);
	const sx = (bitmap.width - side) / 2;
	const sy = (bitmap.height - side) / 2;
	const out = Math.min(PHOTO_SIZE_PX, side);
	const canvas = document.createElement("canvas");
	canvas.width = out;
	canvas.height = out;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("no canvas");
	ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, out, out);
	bitmap.close();
	for (const quality of [0.85, 0.7, 0.55]) {
		const blob = await new Promise<Blob | null>((resolve) =>
			canvas.toBlob(resolve, "image/jpeg", quality),
		);
		if (blob && blob.size <= MAX_PHOTO_BYTES) return blob;
	}
	throw new Error("too big");
}

export function PhotoPicker({
	personId,
	hasPhoto,
}: {
	personId: string;
	hasPhoto: boolean;
}) {
	const input = useRef<HTMLInputElement>(null);
	const router = useRouter();
	const [pending, startTransition] = useTransition();
	const [message, setMessage] = useState<string | null>(null);

	function onFile(file: File | undefined) {
		if (!file) return;
		setMessage(null);
		startTransition(async () => {
			let blob: Blob;
			try {
				blob = await shrinkToJpeg(file);
			} catch {
				setMessage("That photo couldn't be opened. Try a different one.");
				return;
			}
			const form = new FormData();
			form.set("personId", personId);
			form.set("photo", blob, "photo.jpg");
			const result = await uploadPersonPhotoAction(form);
			if (!result.ok) setMessage(result.error.message);
			else router.refresh();
			if (input.current) input.current.value = "";
		});
	}

	function onRemove() {
		setMessage(null);
		startTransition(async () => {
			const result = await removePersonPhotoAction(personId);
			if (!result.ok) setMessage(result.error.message);
			else router.refresh();
		});
	}

	return (
		<div className="flex flex-col items-center gap-1 sm:items-start">
			<div className="flex gap-1.5">
				<button
					type="button"
					onClick={() => input.current?.click()}
					disabled={pending}
					className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-4 font-semibold text-sm hover:bg-muted/50 disabled:opacity-50"
				>
					<Camera className="size-4" aria-hidden />
					{pending ? "Saving…" : hasPhoto ? "Change photo" : "Add photo"}
				</button>
				{hasPhoto ? (
					<button
						type="button"
						onClick={onRemove}
						disabled={pending}
						aria-label="Remove photo"
						className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-destructive text-sm hover:bg-muted/50 disabled:opacity-50"
					>
						<Trash2 className="size-3.5" aria-hidden />
					</button>
				) : null}
			</div>
			<input
				ref={input}
				type="file"
				accept="image/*"
				className="sr-only"
				tabIndex={-1}
				aria-hidden
				onChange={(e) => onFile(e.target.files?.[0])}
			/>
			{message ? (
				<p role="alert" className="text-destructive text-xs">
					{message}
				</p>
			) : null}
		</div>
	);
}
