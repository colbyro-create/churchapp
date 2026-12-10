"use client";

// Group resource forms (docs/07 § 41): add a link or a file, and change a
// resource's details. Used in both apps by group leaders.
// A file goes: ask the server for a signed upload link → the browser sends
// the file straight to private storage → the server checks it and saves.

import { Check, Link2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	type ResourceFormState,
	saveResourceFileAction,
	saveResourceFormAction,
	startResourceUploadAction,
} from "../resource-actions";
import {
	checkResourceFile,
	formatBytes,
	MAX_RESOURCE_BYTES,
	RESOURCE_ACCEPT,
} from "../resources-rules";
import { RESOURCE_VISIBILITIES, RESOURCE_VISIBILITY_LABEL } from "../schema";
import { areaClass, Field, selectClass } from "./fields";

function Alert({ text }: { text?: string | null }) {
	if (!text) return null;
	return (
		<p
			role="alert"
			className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
		>
			{text}
		</p>
	);
}

function VisibilityField({
	id,
	value,
}: {
	id: string;
	value: "members" | "leaders";
}) {
	return (
		<Field id={id} label="Who can see it">
			<select
				id={id}
				name="visibility"
				defaultValue={value}
				className={selectClass}
			>
				{RESOURCE_VISIBILITIES.map((v) => (
					<option key={v} value={v}>
						{RESOURCE_VISIBILITY_LABEL[v]}
					</option>
				))}
			</select>
		</Field>
	);
}

function DetailFields({
	prefix,
	name = "",
	description = "",
	visibility = "members",
}: {
	prefix: string;
	name?: string;
	description?: string;
	visibility?: "members" | "leaders";
}) {
	return (
		<>
			<Field id={`${prefix}-name`} label="Name">
				<Input
					id={`${prefix}-name`}
					name="name"
					required
					maxLength={120}
					defaultValue={name}
					placeholder="e.g. Week 3 study guide"
				/>
			</Field>
			<Field id={`${prefix}-description`} label="Description (optional)">
				<textarea
					id={`${prefix}-description`}
					name="description"
					maxLength={1000}
					defaultValue={description}
					className={`${areaClass} min-h-20`}
				/>
			</Field>
			<VisibilityField id={`${prefix}-visibility`} value={visibility} />
		</>
	);
}

/** Add a link or a file. */
export function AddResource({
	groupId,
	storageOn,
}: {
	groupId: string;
	storageOn: boolean;
}) {
	const [mode, setMode] = useState<"link" | "file">("link");
	const tab = (on: boolean) =>
		`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold ${on ? "bg-hc-teal-dark text-white" : "border border-border"}`;
	return (
		<div className="flex flex-col gap-4">
			<div className="flex gap-2" role="tablist" aria-label="Add a">
				<button
					type="button"
					role="tab"
					aria-selected={mode === "link"}
					className={tab(mode === "link")}
					onClick={() => setMode("link")}
				>
					<Link2 className="size-4" aria-hidden /> Link
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={mode === "file"}
					className={tab(mode === "file")}
					onClick={() => setMode("file")}
				>
					<Upload className="size-4" aria-hidden /> File
				</button>
			</div>
			{mode === "link" ? (
				<LinkForm groupId={groupId} />
			) : storageOn ? (
				<FileForm groupId={groupId} />
			) : (
				<p className="text-muted-foreground text-sm">
					Files can be added once the church's file storage is set up. Links
					work now.
				</p>
			)}
		</div>
	);
}

function LinkForm({ groupId }: { groupId: string }) {
	const [state, action, pending] = useActionState<ResourceFormState, FormData>(
		saveResourceFormAction,
		{ attempt: 0 },
	);
	return (
		<form
			key={state.saved ?? "new"}
			action={action}
			className="flex flex-col gap-3"
		>
			<input type="hidden" name="groupId" value={groupId} />
			<Alert text={state.error} />
			{state.saved ? (
				<p role="status" className="flex items-center gap-1 text-sm">
					<Check className="size-4" aria-hidden /> Link added.
				</p>
			) : null}
			<Field id="new-link-url" label="Link">
				<Input
					id="new-link-url"
					name="url"
					type="url"
					required
					inputMode="url"
					placeholder="https://"
				/>
			</Field>
			<DetailFields prefix="new-link" />
			<div>
				<Button type="submit" disabled={pending}>
					{pending ? "Adding…" : "Add link"}
				</Button>
			</div>
		</form>
	);
}

function FileForm({ groupId }: { groupId: string }) {
	const router = useRouter();
	const [file, setFile] = useState<File | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState<string | null>(null);
	const [done, setDone] = useState(0);

	async function submit(e: React.FormEvent<HTMLFormElement>) {
		e.preventDefault();
		const form = e.currentTarget;
		setError(null);
		if (!file) return setError("Choose a file first.");
		const check = checkResourceFile(file.name, file.size);
		if (!check.ok) return setError(check.message);
		const data = new FormData(form);
		const field = (n: string) => String(data.get(n) ?? "");
		setBusy("Uploading…");
		try {
			const start = await startResourceUploadAction({
				groupId,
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
			const saved = await saveResourceFileAction({
				groupId,
				key: start.data.key,
				fileName: file.name,
				name: field("name") || file.name,
				description: field("description"),
				visibility: field("visibility"),
			});
			if (!saved.ok) return setError(saved.error.message);
			setFile(null);
			setDone((n) => n + 1);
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
			<Alert text={error} />
			{done && !file ? (
				<p role="status" className="flex items-center gap-1 text-sm">
					<Check className="size-4" aria-hidden /> File added.
				</p>
			) : null}
			<Field
				id="new-file"
				label="File"
				hint={`PDF, pictures, Word, Excel, PowerPoint, Keynote, Pages, text or audio — up to ${formatBytes(MAX_RESOURCE_BYTES)}.`}
			>
				<input
					id="new-file"
					type="file"
					accept={RESOURCE_ACCEPT}
					required
					onChange={(e) => setFile(e.currentTarget.files?.[0] ?? null)}
					className="text-sm file:mr-3 file:rounded-full file:border file:border-border file:bg-transparent file:px-4 file:py-2 file:font-semibold"
				/>
			</Field>
			<DetailFields prefix="new-file" />
			<div>
				<Button type="submit" disabled={!!busy}>
					{busy ?? "Add file"}
				</Button>
			</div>
		</form>
	);
}

/** Change a resource's name, description, who sees it, and a link's address. */
export function EditResource({
	groupId,
	r,
}: {
	groupId: string;
	r: {
		id: string;
		kind: "link" | "file";
		name: string;
		description: string | null;
		url: string | null;
		visibility: "members" | "leaders";
	};
}) {
	const [state, action, pending] = useActionState<ResourceFormState, FormData>(
		saveResourceFormAction,
		{ attempt: 0 },
	);
	const prefix = `edit-${r.id}`;
	return (
		<form action={action} className="flex flex-col gap-3 pt-3">
			<input type="hidden" name="groupId" value={groupId} />
			<input type="hidden" name="id" value={r.id} />
			<Alert text={state.error} />
			{r.kind === "link" ? (
				<Field id={`${prefix}-url`} label="Link">
					<Input
						id={`${prefix}-url`}
						name="url"
						type="url"
						required
						defaultValue={r.url ?? ""}
					/>
				</Field>
			) : null}
			<DetailFields
				prefix={prefix}
				name={r.name}
				description={r.description ?? ""}
				visibility={r.visibility}
			/>
			<div className="flex items-center gap-3">
				<Button type="submit" size="sm" disabled={pending}>
					{pending ? "Saving…" : "Save"}
				</Button>
				{state.saved && !state.error ? (
					<span role="status" className="flex items-center gap-1 text-sm">
						<Check className="size-4" aria-hidden /> Saved
					</span>
				) : null}
			</div>
		</form>
	);
}
