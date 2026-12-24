// Heart City Present (docs/07 § 125): turn lyrics and typed words into
// slides. Pure — no DB, no React — so the leader app, the Present app and
// the tests all agree on what a slide is.
//
// Lyrics format (also what SongSelect-style copies look like):
//   [Verse 1]            ← a heading in brackets, or a known word alone on
//   Amazing grace…          its line ("Verse 1", "Chorus", "Bridge:" …)
//   That saved…
//                        ← a blank line starts a new slide
//   I once was lost…

export type Slide = {
	/** Song part ("Verse 1") — shown on the operator screen + back wall. */
	label: string | null;
	text: string;
	/** Small line under the words, e.g. "Psalm 23:1–3 (ESV)". */
	caption: string | null;
	/** Preacher's notes for this step (sermon notes only, docs/07 § 127). */
	notes?: string | null;
};

export type LyricSection = { label: string; slides: string[] };

/** Most lines on one slide before it's split in pairs. */
export const MAX_LINES = 4;
export const MAX_LYRICS = 20_000;
export const MAX_BODY = 20_000;

const BARE_HEADING =
	/^(verse|chorus|pre-?chorus|bridge|tag|intro|outro|ending|interlude|refrain|vamp|turnaround|instrumental)(\s*\d+)?\s*:?$/i;

function cleanLabel(raw: string): string {
	const t = raw.trim().replace(/:$/, "").replace(/\s+/g, " ");
	// "verse 1" → "Verse 1", "pre-chorus" → "Pre-Chorus"
	return t
		.split(" ")
		.map((w) =>
			w
				.split("-")
				.map((p) => (p ? p[0].toUpperCase() + p.slice(1).toLowerCase() : p))
				.join("-"),
		)
		.join(" ");
}

function headingOf(line: string): string | null {
	const t = line.trim();
	const br = /^\[(.{1,40})\]$/.exec(t);
	if (br) return cleanLabel(br[1]);
	if (BARE_HEADING.test(t)) return cleanLabel(t);
	return null;
}

/** One block of lines → one or more slides (long blocks split in pairs). */
function chunk(lines: string[]): string[] {
	const kept = lines.map((l) => l.trim()).filter(Boolean);
	if (kept.length === 0) return [];
	if (kept.length <= MAX_LINES) return [kept.join("\n")];
	const out: string[] = [];
	for (let i = 0; i < kept.length; i += 2) {
		out.push(kept.slice(i, i + 2).join("\n"));
	}
	return out;
}

/** Split text on blank lines into slides. */
export function splitSlides(text: string | null | undefined): string[] {
	if (!text) return [];
	const out: string[] = [];
	let block: string[] = [];
	for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
		if (line.trim() === "") {
			out.push(...chunk(block));
			block = [];
		} else block.push(line);
	}
	out.push(...chunk(block));
	return out;
}

/** Lyrics → named parts, in the order they're written. */
export function parseLyrics(text: string | null | undefined): LyricSection[] {
	if (!text) return [];
	const sections: { label: string; lines: string[] }[] = [];
	let cur: { label: string; lines: string[] } | null = null;
	for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
		const h = headingOf(line);
		if (h) {
			cur = { label: h, lines: [] };
			sections.push(cur);
			continue;
		}
		if (!cur) {
			if (line.trim() === "") continue;
			cur = { label: "Lyrics", lines: [] };
			sections.push(cur);
		}
		cur.lines.push(line);
	}
	// Same heading written twice (e.g. a chorus pasted again) → one part.
	const merged = new Map<string, string[]>();
	for (const s of sections) {
		const slides = splitSlides(s.lines.join("\n"));
		if (!merged.has(s.label)) merged.set(s.label, slides);
	}
	return [...merged].map(([label, slides]) => ({ label, slides }));
}

const SHORT: Record<string, string> = {
	v: "Verse",
	c: "Chorus",
	pc: "Pre-Chorus",
	pre: "Pre-Chorus",
	b: "Bridge",
	t: "Tag",
	i: "Intro",
	o: "Outro",
	e: "Ending",
};

/** "V1, C, Bridge" → ["Verse 1", "Chorus", "Bridge"] (before matching). */
export function parseSequence(text: string | null | undefined): string[] {
	if (!text) return [];
	return text
		.split(/[,\n;]+/)
		.map((p) => p.trim())
		.filter(Boolean)
		.map((p) => {
			const m = /^([a-z-]+)\s*(\d+)?$/i.exec(p);
			if (m) {
				const word = SHORT[m[1].toLowerCase()];
				if (word) return m[2] ? `${word} ${m[2]}` : word;
			}
			return cleanLabel(p);
		});
}

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * The song's slides in order. An order part that doesn't match a written
 * part is skipped (and listed in `missing`); "Chorus" also matches a
 * lone "Chorus 1".
 */
export function songSlides(
	lyrics: string | null | undefined,
	sequence: string | null | undefined,
): { slides: Slide[]; missing: string[]; parts: string[] } {
	const sections = parseLyrics(lyrics);
	const byKey = new Map(sections.map((s) => [key(s.label), s]));
	const order = parseSequence(sequence);
	const missing: string[] = [];
	const picked: LyricSection[] = [];
	if (order.length === 0) picked.push(...sections);
	for (const name of order) {
		const s = byKey.get(key(name)) ?? byKey.get(`${key(name)}1`);
		if (s) picked.push(s);
		else missing.push(name);
	}
	return {
		slides: picked.flatMap((s) =>
			s.slides.map((text) => ({ label: s.label, text, caption: null })),
		),
		missing,
		parts: sections.map((s) => s.label),
	};
}

/** Scripture or other typed words → slides; scripture gets a caption. */
export function bodySlides(
	body: string | null | undefined,
	opts: { reference?: string | null; translation?: string | null } = {},
): Slide[] {
	const ref = opts.reference?.trim() || null;
	const tr = opts.translation?.trim() || null;
	const caption = ref ? (tr ? `${ref} (${tr})` : ref) : tr ? `(${tr})` : null;
	return splitSlides(body).map((text) => ({ label: null, text, caption }));
}
