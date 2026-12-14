"use client";

// Wide picture picker for events and groups (docs/07 §§ 36–37): choose →
// crop to 16:9 → shrink to a JPEG on the phone → upload. Re-drawing on a
// canvas also strips hidden photo data (like GPS location).

import { ImagePlus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import type { ActionResult } from "@/lib/actions/result";
import {
	EVENT_IMAGE_HEIGHT,
	EVENT_IMAGE_WIDTH,
	MAX_EVENT_IMAGE_BYTES,
} from "@/modules/calendar/image-limits";

/** Square logos (team icons, docs/07 § 88) are small. */
const SQUARE_SIDE = 512;

async function shrinkToJpeg(file: File, square = false): Promise<Blob> {
	const bitmap = await createImageBitmap(file);
	const ratio = square ? 1 : EVENT_IMAGE_WIDTH / EVENT_IMAGE_HEIGHT;
	let sw = bitmap.width;
	let sh = sw / ratio;
	if (sh > bitmap.height) {
		sh = bitmap.height;
		sw = sh * ratio;
	}
	const sx = (bitmap.width - sw) / 2;
	const sy = (bitmap.height - sh) / 2;
	const outW = Math.round(
		Math.min(square ? SQUARE_SIDE : EVENT_IMAGE_WIDTH, sw),
	);
	const outH = Math.round(outW / ratio);
	const canvas = document.createElement("canvas");
	canvas.width = outW;
	canvas.height = outH;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("no canvas");
	// See-through logos get a white background instead of black.
	ctx.fillStyle = "#ffffff";
	ctx.fillRect(0, 0, outW, outH);
	ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, outW, outH);
	bitmap.close();
	for (const quality of [0.85, 0.72, 0.6, 0.5]) {
		const blob = await new Promise<Blob | null>((resolve) =>
			canvas.toBlob(resolve, "image/jpeg", quality),
		);
		if (blob && blob.size <= MAX_EVENT_IMAGE_BYTES) return blob;
	}
	throw new Error("too big");
}

export function WideImagePicker({
	id,
	idField,
	hasImage,
	note,
	upload,
	remove,
	square = false,
}: {
	id: string;
	/** Form field the upload action reads the id from. */
	idField: string;
	hasImage: boolean;
	/** Extra line under the buttons. */
	note?: string;
	upload: (form: FormData) => Promise<ActionResult<null>>;
	remove: (id: string) => Promise<ActionResult<null>>;
	/** Crop to a square (logos) instead of 16:9. */
	square?: boolean;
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
				blob = await shrinkToJpeg(file, square);
			} catch {
				setMessage("That picture couldn't be opened. Try a different one.");
				return;
			}
			const form = new FormData();
			form.set(idField, id);
			form.set("image", blob, "picture.jpg");
			const result = await upload(form);
			if (!result.ok) setMessage(result.error.message);
			else router.refresh();
			if (input.current) input.current.value = "";
		});
	}

	function onRemove() {
		setMessage(null);
		startTransition(async () => {
			const result = await remove(id);
			if (!result.ok) setMessage(result.error.message);
			else router.refresh();
		});
	}

	return (
		<div className="flex flex-col gap-1">
			<div className="flex flex-wrap items-center gap-2">
				<button
					type="button"
					onClick={() => input.current?.click()}
					disabled={pending}
					className="inline-flex h-11 items-center gap-1.5 rounded-full border border-border px-4 font-medium text-base hover:bg-muted/50 disabled:opacity-50"
				>
					<ImagePlus className="size-4" aria-hidden />
					{pending ? "Saving…" : hasImage ? "Change picture" : "Add picture"}
				</button>
				{hasImage ? (
					<button
						type="button"
						onClick={onRemove}
						disabled={pending}
						className="inline-flex h-11 items-center gap-1.5 rounded-full border border-border px-4 text-destructive text-base hover:bg-muted/50 disabled:opacity-50"
					>
						<Trash2 className="size-4" aria-hidden />
						Remove
					</button>
				) : null}
			</div>
			<p className="text-muted-foreground text-xs">
				{square
					? "Square pictures work best."
					: "Wide pictures work best (16:9, like a slide)."}
				{note ? ` ${note}` : ""}
			</p>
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
