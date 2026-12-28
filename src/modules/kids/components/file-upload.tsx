"use client";

// Add a file to a kids lesson (docs/07 § 139). The file goes straight from
// the browser to private storage with a signed link; the server then checks
// it and saves the row.

import { Check, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatBytes } from "@/modules/groups/resources-rules";
import { saveKidsFileAction, startKidsUploadAction } from "../actions";
import { checkKidsFile, KIDS_ACCEPT, MAX_KIDS_BYTES } from "../rules";

export function KidsFileUpload({ weekId }: { weekId: string }) {
	const router = useRouter();
	const [file, setFile] = useState<File | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState<string | null>(null);
	const [done, setDone] = useState(false);

	async function submit(e: React.FormEvent<HTMLFormElement>) {
		e.preventDefault();
		const form = e.currentTarget;
		setError(null);
		setDone(false);
		if (!file) return setError("Choose a file first.");
		const check = checkKidsFile(file.name, file.size);
		if (!check.ok) return setError(check.message);
		const data = new FormData(form);
		const field = (n: string) => String(data.get(n) ?? "");
		setBusy("Uploading…");
		try {
			const start = await startKidsUploadAction({
				weekId,
				fileName: file.name,
				size: file.size,
			});
			if (!start.ok) return setError(start.error.message);
			const put = await fetch(start.data.uploadUrl, {
				method: "PUT",
				headers: { "Content-Type": start.data.contentType },
				body: file,
			});
			if (!put.ok) return setError("The upload didn't finish. Try again.");
			setBusy("Saving…");
			const saved = await saveKidsFileAction({
				weekId,
				key: start.data.key,
				fileName: file.name,
				title: field("title") || file.name,
				description: field("description"),
			});
			if (!saved.ok) return setError(saved.error.message);
			setFile(null);
			setDone(true);
			form.reset();
			router.refresh();
		} catch {
			setError(
				"The upload didn't finish. Check your connection and try again.",
			);
		} finally {
			setBusy(null);
		}
	}

	return (
		<form onSubmit={submit} className="flex flex-col gap-3">
			{error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{error}
				</p>
			) : null}
			{done ? (
				<p role="status" className="flex items-center gap-1 text-sm">
					<Check className="size-4" aria-hidden="true" /> File added.
				</p>
			) : null}
			<label className="flex flex-col gap-1.5">
				<span className="font-semibold">File</span>
				<input
					type="file"
					accept={KIDS_ACCEPT}
					required
					onChange={(e) => setFile(e.currentTarget.files?.[0] ?? null)}
					className="text-sm file:mr-3 file:rounded-full file:border file:border-border file:bg-transparent file:px-4 file:py-2 file:font-semibold"
				/>
				<span className="text-muted-foreground text-xs">
					PDF, pictures, Word, PowerPoint, audio or MP4 video — up to{" "}
					{formatBytes(MAX_KIDS_BYTES)}.
				</span>
			</label>
			<label htmlFor="kids-file-title" className="flex flex-col gap-1.5">
				<span className="font-semibold">Name (optional)</span>
				<Input
					id="kids-file-title"
					name="title"
					maxLength={120}
					placeholder="e.g. Family activity sheet"
				/>
			</label>
			<label htmlFor="kids-file-description" className="flex flex-col gap-1.5">
				<span className="font-semibold">A line for parents (optional)</span>
				<Input
					id="kids-file-description"
					name="description"
					maxLength={300}
					placeholder="e.g. Print this and do it at dinner"
				/>
			</label>
			<div>
				<Button type="submit" disabled={!!busy}>
					<Upload className="size-4" aria-hidden="true" />
					{busy ?? "Add file"}
				</Button>
			</div>
		</form>
	);
}
