"use client";
// Media along the bottom of the operator (docs/07 § 128): the announcements
// loop and every library folder, always in view. Tap = get it ready.

import { FolderOpen, Laptop, Megaphone, RefreshCw } from "lucide-react";
import { useState } from "react";
import { asMediaPlay, type Backdrop, type MediaPlay } from "../deck";
import type { FolderKind, VideoEnd } from "../library-rules";
import { BackdropPreview } from "./backdrop-tile";
import type { LocalFolderApi } from "./local-folder";

export type StripFolder = {
	id: string;
	name: string;
	kind: FolderKind;
	items: Backdrop[];
};

const LOCAL_SETUP = "local-setup";

export type StripReady =
	| { kind: "media"; media: MediaPlay; end: VideoEnd; from: string }
	| { kind: "loop"; from: string };

export function MediaStrip({
	library,
	announcements,
	ready,
	onReady,
	computer,
}: {
	library: StripFolder[];
	announcements: Backdrop[];
	ready: StripReady | null;
	onReady: (r: StripReady) => void;
	/** "This computer" folder (docs/07 § 130). */
	computer?: LocalFolderApi;
}) {
	const cloud = library.filter((f) => f.kind !== "props");
	// This computer's folders come first once connected — that's where the
	// big videos live. Before that, one "This computer" tab to set it up.
	const local: (StripFolder & { local: true })[] =
		computer?.state === "ready"
			? computer.folders.map((f) => ({ ...f, kind: "videos", local: true }))
			: computer && computer.state !== "loading"
				? [
						{
							id: LOCAL_SETUP,
							name: "This computer",
							kind: "videos",
							items: [],
							local: true,
						},
					]
				: [];
	const folders: (StripFolder & { local?: true })[] = [...local, ...cloud];
	const [open, setOpen] = useState<string>("");
	const folder =
		folders.find((f) => f.id === open) ??
		folders.find((f) => f.items.length) ??
		folders[0];
	return (
		<div className="flex min-h-0 items-stretch gap-3 border-white/10 border-t bg-[#0e1519] px-3 py-2">
			<div
				role="tablist"
				aria-label="Media folders"
				className="grid shrink-0 auto-rows-min grid-cols-2 content-start gap-1 overflow-y-auto"
			>
				{folders.map((f) => (
					<button
						key={f.id}
						type="button"
						role="tab"
						aria-selected={f.id === folder?.id}
						onClick={() => setOpen(f.id)}
						title={f.local ? "On this computer" : "In the media library"}
						className={`flex min-h-8 items-center gap-1 rounded-full px-3 text-left font-semibold text-xs ${f.id === folder?.id ? "bg-[#016E82]" : "bg-white/5 hover:bg-white/10"}`}
					>
						{f.local ? (
							<Laptop className="size-3.5 shrink-0" aria-hidden="true" />
						) : null}
						<span className="truncate">{f.name}</span>
						{f.id === LOCAL_SETUP ? null : (
							<span className="text-white/50">{f.items.length}</span>
						)}
					</button>
				))}
			</div>
			<ul className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
				<li className="shrink-0">
					<button
						type="button"
						onClick={() => onReady({ kind: "loop", from: "strip-loop" })}
						aria-pressed={ready?.kind === "loop"}
						className={`flex aspect-video h-full max-h-24 flex-col items-start justify-end gap-1 rounded-lg bg-gradient-to-br from-[#016E82] to-[#0B2E36] p-2 text-left font-semibold text-xs ${ready?.kind === "loop" ? "outline outline-[3px] outline-[#F5B841]" : "outline outline-1 outline-white/10 hover:outline-white/40"}`}
					>
						<Megaphone className="size-4" aria-hidden="true" />
						Announcements loop ({announcements.length})
					</button>
				</li>
				{folder?.local && computer ? (
					<li className="flex shrink-0 flex-col justify-center gap-1">
						{folder.id === LOCAL_SETUP ? null : (
							<>
								<button
									type="button"
									onClick={computer.refresh}
									className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white/10 px-3 font-semibold text-xs hover:bg-white/15"
									title="Pick up files you've added to the folder"
								>
									<RefreshCw className="size-3.5" aria-hidden="true" />
									Check for new files
								</button>
								<button
									type="button"
									onClick={computer.choose}
									className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white/5 px-3 text-xs hover:bg-white/10"
								>
									<FolderOpen className="size-3.5" aria-hidden="true" />
									Change folder
								</button>
							</>
						)}
					</li>
				) : null}
				{folder?.id === LOCAL_SETUP && computer ? (
					<li className="flex max-w-xl flex-col justify-center gap-2 px-3 text-sm text-white/70">
						{computer.state === "unsupported" ? (
							<p>
								Big videos can play straight from a folder on this computer —
								open Present in <strong>Chrome or Edge</strong> on the Sunday
								Mac to use it.
							</p>
						) : computer.state === "permission" ? (
							<>
								<p>
									Chrome needs one tap to open your folder
									{computer.name ? ` "${computer.name}"` : ""} again.
								</p>
								<button
									type="button"
									onClick={computer.allow}
									className="inline-flex min-h-11 items-center gap-2 self-start rounded-full bg-[#016E82] px-4 font-semibold text-white hover:bg-[#0197B2]"
								>
									<FolderOpen className="size-4" aria-hidden="true" />
									Open my folder
								</button>
							</>
						) : (
							<>
								<p>
									Play big videos straight from a folder on this computer —
									nothing is uploaded. Drag downloads into the folder;
									sub-folders become their own tabs.
								</p>
								<button
									type="button"
									onClick={computer.choose}
									className="inline-flex min-h-11 items-center gap-2 self-start rounded-full bg-[#016E82] px-4 font-semibold text-white hover:bg-[#0197B2]"
								>
									<FolderOpen className="size-4" aria-hidden="true" />
									Choose folder
								</button>
							</>
						)}
						{computer.error ? (
							<p className="text-[#F26B4F]">{computer.error}</p>
						) : null}
					</li>
				) : folder?.items.length ? (
					folder.items.map((m) => {
						const on = ready?.kind === "media" && ready.media.id === m.id;
						return (
							<li key={m.id} className="w-40 shrink-0">
								<button
									type="button"
									title={m.name}
									onClick={() => {
										const media = asMediaPlay(m);
										onReady({
											kind: "media",
											media,
											end: media.end,
											from: `strip-${m.id}`,
										});
									}}
									aria-pressed={on}
									className={`relative block w-full overflow-hidden rounded-lg ${on ? "outline outline-[3px] outline-[#F5B841]" : "outline outline-1 outline-white/10 hover:outline-white/40"}`}
								>
									<BackdropPreview
										b={m}
										play={false}
										className="rounded-none"
									/>
									<span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 to-transparent px-2 pt-3 pb-1 text-left font-semibold text-[11px]">
										{m.name}
									</span>
								</button>
							</li>
						);
					})
				) : (
					<li className="self-center px-3 text-sm text-white/50">
						{folder?.local
							? `Nothing in ${folder.name} yet. Drag pictures or videos (.mp4, .mov) into the folder on this computer, then Check for new files.`
							: `Nothing in ${folder?.name ?? "this folder"} yet. Add files in the leader app: Present → Media library.`}
					</li>
				)}
			</ul>
		</div>
	);
}
