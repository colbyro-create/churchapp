"use client";
// Media along the bottom of the operator (docs/07 § 128): the announcements
// loop and every library folder, always in view. Tap = get it ready.

import { Megaphone } from "lucide-react";
import { useState } from "react";
import { asMediaPlay, type Backdrop, type MediaPlay } from "../deck";
import type { FolderKind, VideoEnd } from "../library-rules";
import { BackdropPreview } from "./backdrop-tile";

export type StripFolder = {
	id: string;
	name: string;
	kind: FolderKind;
	items: Backdrop[];
};

export type StripReady =
	| { kind: "media"; media: MediaPlay; end: VideoEnd; from: string }
	| { kind: "loop"; from: string };

export function MediaStrip({
	library,
	announcements,
	ready,
	onReady,
}: {
	library: StripFolder[];
	announcements: Backdrop[];
	ready: StripReady | null;
	onReady: (r: StripReady) => void;
}) {
	const folders = library.filter((f) => f.kind !== "props");
	const [open, setOpen] = useState<string>(
		folders.find((f) => f.items.length)?.id ?? folders[0]?.id ?? "",
	);
	const folder = folders.find((f) => f.id === open) ?? folders[0];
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
						className={`min-h-8 rounded-full px-3 text-left font-semibold text-xs ${f.id === folder?.id ? "bg-[#016E82]" : "bg-white/5 hover:bg-white/10"}`}
					>
						{f.name}
						<span className="ml-1 text-white/50">{f.items.length}</span>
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
				{folder?.items.length ? (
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
						Nothing in {folder?.name ?? "this folder"} yet. Add files in the
						leader app: Present → Media library.
					</li>
				)}
			</ul>
		</div>
	);
}
