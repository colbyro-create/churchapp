"use client";
// Edit in place inside the Present operator (docs/07 § 128). Editors
// (present.edit) change a song's words and this week's order, verses,
// words, backdrop, band note, auto-advance and hide — with the slides
// previewed as they type. Adding and moving items needs
// serviceplan.edit_order (the server checks both).

import {
	ArrowDown,
	ArrowUp,
	BookOpen,
	Check,
	ExternalLink,
	Plus,
	X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import type { Cue } from "../deck";
import {
	addItemAction,
	linkSongAction,
	moveItemAction,
	newSongForItemAction,
	saveItemAction,
	saveSongWordsAction,
} from "../editor-actions";
import { lookUpEsvAction } from "../live-actions";
import { PART_STYLE, partKind } from "../parts";
import type { EditorData, EditorItem } from "../queries";
import { TRANSLATIONS } from "../schema";
import { bodySlides, songSlides } from "../slides";
import type { Themes } from "../themes";

export type { EditorData };

const field =
	"h-11 w-full rounded-xl bg-white/10 px-3 text-sm text-white placeholder:text-white/35";
const area =
	"w-full rounded-xl bg-white/10 p-3 font-mono text-sm text-white leading-relaxed placeholder:text-white/35";
const chip =
	"inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 font-semibold text-sm disabled:opacity-40";

function Label({ children }: { children: React.ReactNode }) {
	return (
		<span className="mb-1 block font-semibold text-white/60 text-xs">
			{children}
		</span>
	);
}

type Msg = { ok: boolean; text: string } | null;

export function ItemEditor({
	planId,
	cue,
	data,
	onClose,
}: {
	planId: string;
	cue: Cue;
	data: EditorData;
	themes: Themes;
	onClose: () => void;
}) {
	const router = useRouter();
	const item = data.items.find((i) => i.id === cue.id);
	const [pending, start] = useTransition();
	const [msg, setMsg] = useState<Msg>(null);
	if (!item)
		return (
			<div className="p-6">
				<p className="text-white/60">This item was removed from the plan.</p>
				<button
					type="button"
					onClick={onClose}
					className={`${chip} mt-3 bg-white/10`}
				>
					Back to slides
				</button>
			</div>
		);
	const run = (
		fn: () => Promise<{ ok: boolean; error?: { message: string } }>,
		done: string,
	) =>
		start(async () => {
			const r = await fn();
			setMsg(
				r.ok
					? { ok: true, text: done }
					: { ok: false, text: r.error?.message ?? "Couldn't save." },
			);
			if (r.ok) router.refresh();
		});
	const index = data.items.findIndex((i) => i.id === item.id);
	return (
		<div className="mx-auto flex max-w-5xl flex-col gap-4 p-4">
			<div className="flex flex-wrap items-center gap-2">
				<h2 className="min-w-0 flex-1 truncate font-bold font-heading text-xl">
					Edit · {item.title}
				</h2>
				{data.canOrder ? (
					<>
						<button
							type="button"
							disabled={pending || index <= 0}
							onClick={() =>
								run(
									() => moveItemAction({ id: item.id, toIndex: index - 1 }),
									"Moved earlier.",
								)
							}
							className={`${chip} bg-white/10 hover:bg-white/15`}
						>
							<ArrowUp className="size-4" aria-hidden="true" />
							Earlier
						</button>
						<button
							type="button"
							disabled={pending || index >= data.items.length - 1}
							onClick={() =>
								run(
									() => moveItemAction({ id: item.id, toIndex: index + 1 }),
									"Moved later.",
								)
							}
							className={`${chip} bg-white/10 hover:bg-white/15`}
						>
							<ArrowDown className="size-4" aria-hidden="true" />
							Later
						</button>
					</>
				) : null}
				<button
					type="button"
					onClick={onClose}
					className={`${chip} bg-[#016E82] hover:bg-[#0197B2]`}
				>
					<Check className="size-4" aria-hidden="true" />
					Done
				</button>
			</div>
			{msg ? (
				<p
					role="status"
					className={`rounded-xl px-3 py-2 text-sm ${msg.ok ? "bg-emerald-500/15 text-emerald-300" : "bg-[#F26B4F]/20 text-[#ffb4a3]"}`}
				>
					{msg.text}
				</p>
			) : null}
			{item.itemType === "song" ? (
				<SongPart item={item} data={data} pending={pending} run={run} />
			) : null}
			<SlidesPart
				item={item}
				data={data}
				planId={planId}
				pending={pending}
				run={run}
			/>
		</div>
	);
}

type Run = (
	fn: () => Promise<{ ok: boolean; error?: { message: string } }>,
	done: string,
) => void;

function SongPart({
	item,
	data,
	pending,
	run,
}: {
	item: EditorItem;
	data: EditorData;
	pending: boolean;
	run: Run;
}) {
	const [songId, setSongId] = useState(item.song?.id ?? "");
	const [lyrics, setLyrics] = useState(item.song?.lyrics ?? "");
	const [order, setOrder] = useState(item.slides.sequence ?? "");
	const preview = useMemo(
		() => songSlides(lyrics, order || item.song?.sequence),
		[lyrics, order, item.song?.sequence],
	);
	return (
		<section className="flex flex-col gap-3 rounded-2xl bg-white/5 p-4">
			<div className="flex flex-wrap items-end gap-2">
				<label className="min-w-[14rem] flex-1">
					<Label>Song in the library</Label>
					<select
						value={songId}
						onChange={(e) => setSongId(e.target.value)}
						className={field}
					>
						<option value="">— Not linked —</option>
						{data.songs.map((s) => (
							<option key={s.id} value={s.id}>
								{s.title}
							</option>
						))}
					</select>
				</label>
				<button
					type="button"
					disabled={pending || songId === (item.song?.id ?? "")}
					onClick={() =>
						run(
							() =>
								linkSongAction({ planItemId: item.id, songId: songId || null }),
							"Song linked.",
						)
					}
					className={`${chip} bg-white/10 hover:bg-white/15`}
				>
					Use this song
				</button>
				{!item.song ? (
					<button
						type="button"
						disabled={pending}
						onClick={() =>
							run(
								() => newSongForItemAction(item.id),
								"New song added. Paste its words below.",
							)
						}
						className={`${chip} bg-white/10 hover:bg-white/15`}
					>
						<Plus className="size-4" aria-hidden="true" />
						New song called “{item.title}”
					</button>
				) : null}
			</div>
			{item.song ? (
				<div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
					<div className="flex flex-col gap-3">
						<label>
							<Label>
								Words — start each part with its name in brackets, like [Verse
								1] or [Chorus]. A blank line starts a new slide.
							</Label>
							<textarea
								value={lyrics}
								onChange={(e) => setLyrics(e.target.value)}
								rows={16}
								className={area}
							/>
						</label>
						<label>
							<Label>
								This week's order (blank = the song's usual order
								{item.song.sequence ? `: ${item.song.sequence}` : ""})
							</Label>
							<input
								value={order}
								onChange={(e) => setOrder(e.target.value)}
								placeholder="Verse 1, Chorus, Verse 2, Chorus, Bridge, Chorus"
								className={field}
							/>
						</label>
						<div className="flex flex-wrap gap-2">
							<button
								type="button"
								disabled={pending || lyrics === (item.song.lyrics ?? "")}
								onClick={() =>
									run(
										() => saveSongWordsAction({ id: item.song?.id, lyrics }),
										"Words saved. They change everywhere this song is used.",
									)
								}
								className={`${chip} bg-[#016E82] hover:bg-[#0197B2]`}
							>
								Save words
							</button>
							<span className="self-center text-white/45 text-xs">
								Words belong to the song, so every service gets the change. The
								order is just for this service (saved with Save below).
							</span>
						</div>
						<input
							type="hidden"
							form={`slides-${item.id}`}
							name="sequence"
							value={order}
						/>
					</div>
					<SlidePreview
						slides={preview.slides}
						note={
							preview.missing.length
								? `Not in the words yet: ${preview.missing.join(", ")}`
								: null
						}
					/>
				</div>
			) : null}
		</section>
	);
}

function SlidePreview({
	slides,
	note,
}: {
	slides: { label: string | null; text: string; caption: string | null }[];
	note: string | null;
}) {
	return (
		<div className="flex min-w-0 flex-col gap-2">
			<span className="font-semibold text-white/60 text-xs">
				Slides ({slides.length})
			</span>
			{note ? <span className="text-[#F5B841] text-xs">{note}</span> : null}
			<ol className="grid max-h-[28rem] grid-cols-2 gap-2 overflow-y-auto pr-1">
				{slides.map((s, i) => {
					const st = PART_STYLE[partKind(s.label)];
					return (
						<li
							// biome-ignore lint/suspicious/noArrayIndexKey: preview order
							key={i}
							className="overflow-hidden rounded-lg bg-black ring-1 ring-white/10"
						>
							<p className="flex aspect-video items-center justify-center whitespace-pre-line p-2 text-center text-[11px] leading-snug">
								{s.text}
							</p>
							<span
								className="block truncate px-2 py-0.5 font-semibold text-[10px]"
								style={
									s.label
										? { background: st.bg, color: st.fg }
										: { background: "#1D3A43" }
								}
							>
								{i + 1} {s.label ?? s.caption ?? ""}
							</span>
						</li>
					);
				})}
			</ol>
		</div>
	);
}

function SlidesPart({
	item,
	data,
	planId,
	pending,
	run,
}: {
	item: EditorItem;
	data: EditorData;
	planId: string;
	pending: boolean;
	run: Run;
}) {
	const s = item.slides;
	const isSong = item.itemType === "song";
	const isWords = !isSong && item.itemType !== "header";
	const [body, setBody] = useState(s.body ?? "");
	const [translation, setTranslation] = useState(s.translation ?? "ESV");
	const [ref, setRef] = useState(item.refScripture || item.title);
	const [looking, startLook] = useTransition();
	const [lookMsg, setLookMsg] = useState<string | null>(null);
	const preview = useMemo(
		() =>
			bodySlides(
				body,
				item.itemType === "scripture" ? { reference: ref, translation } : {},
			),
		[body, item.itemType, ref, translation],
	);
	const save = (form: FormData) => {
		const adv = String(form.get("advance") ?? "").trim();
		run(
			() =>
				saveItemAction({
					planItemId: item.id,
					sequence: isSong ? String(form.get("sequence") ?? "") : null,
					body: isWords ? body : null,
					translation: item.itemType === "scripture" ? translation : null,
					backdropId: String(form.get("backdropId") ?? "") || null,
					stageNote: String(form.get("stageNote") ?? ""),
					hidden: form.get("hidden") === "on",
					mediaId: s.mediaId,
					announcements: s.announcements,
					advanceSeconds: adv ? Number(adv) : null,
				}),
			"Saved.",
		);
	};
	return (
		<form
			id={`slides-${item.id}`}
			action={save}
			className="flex flex-col gap-3 rounded-2xl bg-white/5 p-4"
		>
			{isWords && s.hasSermon ? (
				<p className="text-sm text-white/70">
					This item shows the pastor's sermon notes.{" "}
					<a
						href={`/slides/plans/${planId}/${item.id}/notes`}
						target="_blank"
						rel="noopener"
						className="inline-flex items-center gap-1 font-semibold text-[#5fd4e6] underline"
					>
						Edit sermon notes
						<ExternalLink className="size-3.5" aria-hidden="true" />
					</a>
				</p>
			) : isWords && !s.mediaId && !s.announcements ? (
				<div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
					<div className="flex flex-col gap-3">
						{item.itemType === "scripture" ? (
							<div className="flex flex-wrap items-end gap-2">
								<label className="min-w-[10rem] flex-1">
									<Label>Passage</Label>
									<input
										value={ref}
										onChange={(e) => setRef(e.target.value)}
										className={field}
									/>
								</label>
								<label className="w-28">
									<Label>Translation</Label>
									<select
										value={translation}
										onChange={(e) => setTranslation(e.target.value)}
										className={field}
									>
										{TRANSLATIONS.map((t) => (
											<option key={t}>{t}</option>
										))}
									</select>
								</label>
								{data.esv && translation === "ESV" ? (
									<button
										type="button"
										disabled={looking || !ref.trim()}
										onClick={() =>
											startLook(async () => {
												const r = await lookUpEsvAction(ref);
												if (r.ok) {
													setBody(r.data.text);
													setLookMsg(
														`Filled in ${r.data.reference}. Check it, then Save.`,
													);
												} else setLookMsg(r.error.message);
											})
										}
										className={`${chip} bg-white/10 hover:bg-white/15`}
									>
										<BookOpen className="size-4" aria-hidden="true" />
										{looking ? "Looking up…" : "Fill in ESV"}
									</button>
								) : null}
							</div>
						) : null}
						{lookMsg ? (
							<p className="text-white/60 text-xs">{lookMsg}</p>
						) : null}
						<label>
							<Label>Words — a blank line starts a new slide</Label>
							<textarea
								value={body}
								onChange={(e) => setBody(e.target.value)}
								rows={12}
								className={area}
							/>
						</label>
					</div>
					<SlidePreview slides={preview} note={null} />
				</div>
			) : s.mediaId || s.announcements ? (
				<p className="text-sm text-white/60">
					This item plays{" "}
					{s.announcements ? "the announcements loop" : "a picture or video"}.
					Change what it shows in the leader app: Present → the service's
					slides.
				</p>
			) : null}
			{isSong ? null : <input type="hidden" name="sequence" value="" />}
			<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
				<label>
					<Label>Backdrop</Label>
					<select
						name="backdropId"
						defaultValue={s.backdropId ?? ""}
						className={field}
					>
						<option value="">Service backdrop</option>
						{data.backdrops.map((b) => (
							<option key={b.id} value={b.id}>
								{b.name}
								{b.kind === "video" ? " (motion)" : ""}
							</option>
						))}
					</select>
				</label>
				<label>
					<Label>Note for the band (back wall)</Label>
					<input
						name="stageNote"
						defaultValue={s.stageNote ?? ""}
						maxLength={300}
						className={field}
					/>
				</label>
				<label>
					<Label>Auto-advance (seconds, blank = off)</Label>
					<input
						name="advance"
						type="number"
						min={3}
						max={600}
						inputMode="numeric"
						defaultValue={s.advanceSeconds ?? ""}
						placeholder="e.g. 8 for pre-service slides"
						className={field}
					/>
				</label>
				<label className="flex items-center gap-2 self-end pb-3 text-sm">
					<input
						type="checkbox"
						name="hidden"
						defaultChecked={s.hidden}
						className="size-5 accent-[#0197B2]"
					/>
					Hide from the screens
				</label>
			</div>
			<div>
				<button
					type="submit"
					disabled={pending}
					className={`${chip} bg-[#016E82] hover:bg-[#0197B2]`}
				>
					{pending ? "Saving…" : "Save"}
				</button>
			</div>
		</form>
	);
}

const KINDS = [
	{ value: "song", label: "Song" },
	{ value: "scripture", label: "Scripture" },
	{ value: "segment", label: "Words" },
	{ value: "header", label: "Heading" },
] as const;

/** "+ Add" in the service order: a new item at the end of the service. */
export function AddItem({
	planId,
	songs,
}: {
	planId: string;
	songs: { id: string; title: string }[];
}) {
	const router = useRouter();
	const [open, setOpen] = useState(false);
	const [kind, setKind] = useState<(typeof KINDS)[number]["value"]>("song");
	const [title, setTitle] = useState("");
	const [songId, setSongId] = useState("");
	const [err, setErr] = useState<string | null>(null);
	const [pending, start] = useTransition();
	if (!open)
		return (
			<button
				type="button"
				onClick={() => setOpen(true)}
				className={`${chip} w-full bg-white/10 hover:bg-white/15`}
			>
				<Plus className="size-4" aria-hidden="true" />
				Add to service
			</button>
		);
	const songTitle = songs.find((s) => s.id === songId)?.title ?? "";
	return (
		<form
			className="flex flex-col gap-2 rounded-xl bg-white/5 p-2"
			onSubmit={(e) => {
				e.preventDefault();
				const t = (kind === "song" && !title.trim() ? songTitle : title).trim();
				if (!t) {
					setErr("Type a name.");
					return;
				}
				start(async () => {
					const r = await addItemAction({
						planId,
						itemType: kind,
						title: t,
						refSongId: kind === "song" ? songId || null : null,
						refScripture: kind === "scripture" ? t : null,
					});
					if (!r.ok) setErr(r.error.message);
					else {
						setOpen(false);
						setTitle("");
						setSongId("");
						setErr(null);
						router.refresh();
					}
				});
			}}
		>
			<div className="grid grid-cols-4 gap-1">
				{KINDS.map((k) => (
					<button
						key={k.value}
						type="button"
						onClick={() => setKind(k.value)}
						aria-pressed={kind === k.value}
						className={`min-h-9 rounded-lg font-semibold text-[11px] ${kind === k.value ? "bg-[#016E82]" : "bg-white/10"}`}
					>
						{k.label}
					</button>
				))}
			</div>
			{kind === "song" ? (
				<select
					value={songId}
					onChange={(e) => setSongId(e.target.value)}
					className={field}
					aria-label="Song"
				>
					<option value="">Pick a song…</option>
					{songs.map((s) => (
						<option key={s.id} value={s.id}>
							{s.title}
						</option>
					))}
				</select>
			) : null}
			<input
				value={title}
				onChange={(e) => setTitle(e.target.value)}
				placeholder={
					kind === "song"
						? "Or type a new song's name"
						: kind === "scripture"
							? "Passage, e.g. Psalm 23:1-6"
							: kind === "header"
								? "Heading, e.g. Worship"
								: "Name, e.g. Welcome"
				}
				className={field}
				aria-label="Name"
			/>
			{err ? <p className="text-[#ffb4a3] text-xs">{err}</p> : null}
			<div className="flex gap-2">
				<button
					type="submit"
					disabled={pending}
					className={`${chip} flex-1 bg-[#016E82]`}
				>
					{pending ? "Adding…" : "Add"}
				</button>
				<button
					type="button"
					onClick={() => setOpen(false)}
					className={`${chip} bg-white/10`}
					aria-label="Cancel"
				>
					<X className="size-4" aria-hidden="true" />
				</button>
			</div>
		</form>
	);
}

/** Quick Bible look-up: show a passage right now, or add it to the service. */
export function BibleLookup({
	planId,
	onShow,
	canAdd,
}: {
	planId: string;
	onShow: (ref: string, text: string) => void;
	canAdd: boolean;
}) {
	const router = useRouter();
	const [ref, setRef] = useState("");
	const [found, setFound] = useState<{
		reference: string;
		text: string;
	} | null>(null);
	const [msg, setMsg] = useState<string | null>(null);
	const [pending, start] = useTransition();
	return (
		<div className="flex flex-col gap-2">
			<form
				className="flex gap-1"
				onSubmit={(e) => {
					e.preventDefault();
					if (!ref.trim()) return;
					start(async () => {
						const r = await lookUpEsvAction(ref);
						if (r.ok) {
							setFound(r.data);
							setMsg(null);
						} else {
							setFound(null);
							setMsg(r.error.message);
						}
					});
				}}
			>
				<label className="min-w-0 flex-1">
					<span className="sr-only">Bible passage</span>
					<input
						value={ref}
						onChange={(e) => setRef(e.target.value)}
						placeholder="Bible: John 3:16"
						className={field}
					/>
				</label>
				<button
					type="submit"
					disabled={pending}
					className={`${chip} bg-white/10 px-3`}
					aria-label="Look up"
				>
					<BookOpen className="size-4" aria-hidden="true" />
				</button>
			</form>
			{msg ? <p className="text-white/50 text-xs">{msg}</p> : null}
			{found ? (
				<div className="flex flex-col gap-2 rounded-xl bg-white/5 p-2">
					<p className="font-semibold text-xs">{found.reference} (ESV)</p>
					<p className="line-clamp-4 text-white/70 text-xs">{found.text}</p>
					<div className="flex gap-1">
						<button
							type="button"
							onClick={() => onShow(found.reference, found.text)}
							className={`${chip} min-h-9 flex-1 bg-[#F26B4F] px-2 text-xs`}
						>
							Show now
						</button>
						{canAdd ? (
							<button
								type="button"
								disabled={pending}
								onClick={() =>
									start(async () => {
										const r = await addItemAction({
											planId,
											itemType: "scripture",
											title: found.reference,
											refScripture: found.reference,
											body: found.text,
											translation: "ESV",
										});
										setMsg(
											r.ok
												? "Added to the end of the service."
												: r.error.message,
										);
										if (r.ok) router.refresh();
									})
								}
								className={`${chip} min-h-9 flex-1 bg-white/10 px-2 text-xs`}
							>
								Add to service
							</button>
						) : null}
					</div>
				</div>
			) : null}
		</div>
	);
}
