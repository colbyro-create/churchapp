"use client";
// Upload to the media library (docs/07 §§ 125–126): straight from this device
// to private storage with a signed link, then checked and added to a folder.
import { Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { saveBackdropAction, startBackdropUploadAction } from "../actions";

export function BackdropUpload({
	folderId,
	label = "Upload pictures or videos",
}: {
	folderId?: string;
	label?: string;
} = {}) {
	const input = useRef<HTMLInputElement>(null);
	const router = useRouter();
	const [busy, setBusy] = useState<string | null>(null);
	const [message, setMessage] = useState<string | null>(null);

	async function upload(files: FileList | null) {
		if (!files?.length) return;
		setMessage(null);
		const list = [...files];
		for (const [i, file] of list.entries()) {
			const n = list.length > 1 ? ` (${i + 1} of ${list.length})` : "";
			setBusy(`Uploading ${file.name}${n}… keep this page open.`);
			const started = await startBackdropUploadAction({
				fileName: file.name,
				size: file.size,
			});
			if (!started.ok) {
				setMessage(`${file.name}: ${started.error.message}`);
				continue;
			}
			const put = await fetch(started.data.uploadUrl, {
				method: "PUT",
				headers: { "Content-Type": started.data.contentType },
				body: file,
			}).catch(() => null);
			if (!put?.ok) {
				setMessage(
					`${file.name}: the upload didn't finish. Check your connection and try again.`,
				);
				continue;
			}
			const name = file.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 80);
			const saved = await saveBackdropAction({
				key: started.data.key,
				name,
				folderId: folderId ?? null,
			});
			if (!saved.ok) setMessage(`${file.name}: ${saved.error.message}`);
		}
		setBusy(null);
		if (input.current) input.current.value = "";
		router.refresh();
	}

	return (
		<div className="flex flex-col gap-2">
			<input
				ref={input}
				type="file"
				multiple
				accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm,.m4v"
				className="sr-only"
				id="backdrop-file"
				onChange={(e) => upload(e.target.files)}
				disabled={!!busy}
			/>
			<Button
				type="button"
				onClick={() => input.current?.click()}
				disabled={!!busy}
			>
				<Upload className="size-4" aria-hidden="true" />
				{busy ? "Uploading…" : label}
			</Button>
			{busy ? (
				<p role="status" className="text-muted-foreground text-sm">
					{busy}
				</p>
			) : null}
			{message ? (
				<p
					role="alert"
					className="rounded-xl bg-rose-50 p-3 text-rose-800 text-sm dark:bg-rose-950 dark:text-rose-200"
				>
					{message}
				</p>
			) : null}
		</div>
	);
}
