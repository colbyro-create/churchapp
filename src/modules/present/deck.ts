// Heart City Present (docs/07 § 125): one service's "deck" — every plan item
// in order with its slides, backdrop and band note. Pure.

import { type FolderKind, playStyle, type VideoEnd } from "./library-rules";
import { normalizeSermon, sermonSlides } from "./sermon";
import { bodySlides, type Slide, songSlides } from "./slides";

export type Backdrop = {
	id: string;
	kind: "image" | "video";
	url: string;
	name: string;
	/** Library folder kind — decides sound + what happens at the end. */
	folderKind?: FolderKind | null;
};

/** A picture or video put on screen by itself (docs/07 § 126). */
export type MediaPlay = Backdrop & { sound: boolean; end: VideoEnd };

export function asMediaPlay(b: Backdrop): MediaPlay {
	return { ...b, ...playStyle(b.folderKind ?? null) };
}

export type CueKind = "song" | "scripture" | "words" | "header";

export type Cue = {
	id: string; // plan item id
	kind: CueKind;
	title: string;
	/** Extra line in lists ("Key G", "Psalm 23 · ESV"). */
	detail: string | null;
	slides: Slide[];
	backdrop: Backdrop | null;
	stageNote: string | null;
	/** Why there are no slides yet, in plain words. */
	empty: string | null;
	/** Song credit for the first slide ("Title · Writer · CCLI Song #…"). */
	credit: string | null;
	/** Shows this picture/video instead of words (Ready → Show). */
	media: MediaPlay | null;
	/** Plays the announcements loop (Ready → Show). */
	loop: boolean;
	/** Has the preacher's notes (docs/07 § 127). */
	hasNotes?: boolean;
	missingParts: string[];
	/** Auto-advance every N seconds, looping inside this item (§ 128). */
	advanceSeconds?: number | null;
};

export type DeckItemInput = {
	id: string;
	itemType:
		| "song"
		| "scripture"
		| "segment"
		| "note"
		| "announcement"
		| "header"
		| "media";
	title: string;
	refScripture: string | null;
	song: {
		id: string;
		title?: string;
		author?: string | null;
		ccliNumber?: string | null;
		lyrics: string | null;
		sequence: string | null;
		defaultKey: string | null;
	} | null;
	present: {
		sequence: string | null;
		body: string | null;
		translation: string | null;
		backdropId: string | null;
		stageNote: string | null;
		hidden: boolean;
		mediaId?: string | null;
		announcements?: boolean;
		sermon?: unknown;
		advanceSeconds?: number | null;
	} | null;
};

/** "Amazing Grace · John Newton · CCLI Song #22025" (only parts that exist). */
export function songCredit(song: {
	title?: string;
	author?: string | null;
	ccliNumber?: string | null;
}): string | null {
	const parts = [
		song.title,
		song.author,
		song.ccliNumber ? `CCLI Song #${song.ccliNumber}` : null,
	].filter(Boolean);
	return parts.length ? parts.join(" · ") : null;
}

export function buildDeck(
	items: DeckItemInput[],
	backdrops: Map<string, Backdrop>,
	serviceBackdropId: string | null,
): Cue[] {
	const pick = (id: string | null | undefined) =>
		(id && backdrops.get(id)) ||
		(serviceBackdropId && backdrops.get(serviceBackdropId)) ||
		null;
	const cues: Cue[] = [];
	for (const it of items) {
		const p = it.present;
		if (p?.hidden) continue;
		if (it.itemType === "header") {
			cues.push({
				id: it.id,
				kind: "header",
				title: it.title,
				detail: null,
				slides: [],
				backdrop: null,
				stageNote: null,
				empty: null,
				missingParts: [],
				credit: null,
				media: null,
				loop: false,
			});
			continue;
		}
		const base = {
			id: it.id,
			title: it.title,
			backdrop: pick(p?.backdropId),
			stageNote: p?.stageNote ?? null,
			advanceSeconds: p?.advanceSeconds ?? null,
		};
		const media = p?.mediaId ? backdrops.get(p.mediaId) : undefined;
		if (p?.announcements || media) {
			cues.push({
				...base,
				kind: "words",
				detail: p?.announcements
					? "Announcements loop"
					: media?.kind === "video"
						? "Video"
						: "Picture",
				slides: [],
				empty: null,
				missingParts: [],
				credit: null,
				media: media && !p?.announcements ? asMediaPlay(media) : null,
				loop: !!p?.announcements,
			});
			continue;
		}
		// Sermon notes win over typed words (any item but a song).
		const sermon = normalizeSermon(p?.sermon ?? null);
		if (sermon.steps.length && it.itemType !== "song") {
			cues.push({
				...base,
				kind: "words",
				detail: "Sermon notes",
				slides: sermonSlides(sermon),
				empty: null,
				missingParts: [],
				credit: null,
				media: null,
				loop: false,
				hasNotes: true,
			});
			continue;
		}
		if (it.itemType === "song") {
			if (!it.song) {
				cues.push({
					...base,
					kind: "song",
					detail: null,
					slides: [],
					empty: "Not linked to a song in the library yet.",
					missingParts: [],
					credit: null,
					media: null,
					loop: false,
				});
				continue;
			}
			const r = songSlides(it.song.lyrics, p?.sequence || it.song.sequence);
			cues.push({
				...base,
				kind: "song",
				detail: it.song.defaultKey ? `Key ${it.song.defaultKey}` : null,
				slides: r.slides,
				empty: r.slides.length ? null : "No lyrics yet.",
				missingParts: r.missing,
				credit: songCredit(it.song),
				media: null,
				loop: false,
			});
			continue;
		}
		if (it.itemType === "scripture") {
			const ref = it.refScripture || it.title;
			const slides = bodySlides(p?.body, {
				reference: ref,
				translation: p?.translation,
			});
			cues.push({
				...base,
				kind: "scripture",
				detail: [ref, p?.translation].filter(Boolean).join(" · ") || null,
				slides,
				empty: slides.length ? null : "No verses typed yet.",
				missingParts: [],
				credit: null,
				media: null,
				loop: false,
			});
			continue;
		}
		const slides = bodySlides(p?.body);
		cues.push({
			...base,
			kind: "words",
			detail: null,
			slides,
			// Most non-song items (prayer, offering…) don't need words.
			empty: slides.length ? null : "No slides — shows the backdrop only.",
			missingParts: [],
			credit: null,
			media: null,
			loop: false,
		});
	}
	return cues;
}
