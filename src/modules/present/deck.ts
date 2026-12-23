// Heart City Present (docs/07 § 125): one service's "deck" — every plan item
// in order with its slides, backdrop and band note. Pure.

import { bodySlides, type Slide, songSlides } from "./slides";

export type Backdrop = {
	id: string;
	kind: "image" | "video";
	url: string;
	name: string;
};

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
	missingParts: string[];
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
			});
			continue;
		}
		const base = {
			id: it.id,
			title: it.title,
			backdrop: pick(p?.backdropId),
			stageNote: p?.stageNote ?? null,
		};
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
		});
	}
	return cues;
}
