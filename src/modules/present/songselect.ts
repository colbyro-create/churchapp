// Paste a song copied from SongSelect (or any lyric sheet) — docs/07 § 127.
// Pure. Typical copy:
//
//   Amazing Grace                 ← title (first line)
//
//   Verse 1                       ← part names alone on a line
//   Amazing grace how sweet…
//
//   CCLI Song # 22025             ← footer
//   John Newton
//   © Words: Public Domain
//   For use solely with the SongSelect® Terms of Use…
//   CCLI License # 1234567        ← the church's licence (ignored here)

import { parseLyrics } from "./slides";

export type ParsedSong = {
	title: string;
	author: string | null;
	ccliNumber: string | null;
	lyrics: string;
	/** Part order as pasted, e.g. "Verse 1, Chorus, Verse 2". */
	sequence: string | null;
};

const SONG_NO = /^ccli\s*song\s*(?:#|no\.?|number)?\s*:?\s*(\d{3,9})\s*$/i;
const FOOTER =
	/^(©|\(c\)|copyright\b|ccli\s*licen[cs]e|for use solely|all rights reserved|admin\.? by|used by permission|songselect|www\.|https?:)/i;

export function parseSongSelect(raw: string): ParsedSong {
	const lines = raw.replace(/\r\n?/g, "\n").split("\n");
	let ccliNumber: string | null = null;
	let footerAt = lines.length;
	for (let i = 0; i < lines.length; i++) {
		const m = lines[i].trim().match(SONG_NO);
		if (m) {
			ccliNumber = m[1];
			footerAt = Math.min(footerAt, i);
			break;
		}
	}
	// Author = first non-footer line after "CCLI Song #".
	let author: string | null = null;
	if (ccliNumber) {
		for (const l of lines.slice(footerAt + 1)) {
			const t = l.trim();
			if (!t) continue;
			if (FOOTER.test(t)) break;
			author = t.replace(/\s*\|\s*/g, ", ").slice(0, 200);
			break;
		}
	}
	// Drop any footer lines (licence, copyright) even without a song number.
	const body = lines.slice(0, footerAt).filter((l) => !FOOTER.test(l.trim()));
	while (body.length && !body[0].trim()) body.shift();
	const title = (body.shift() ?? "").trim().slice(0, 200);
	const lyrics = body
		.join("\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
	const parts = parseLyrics(lyrics).map((s) => s.label);
	const sequence = parts.length > 1 ? parts.join(", ") : null;
	return { title, author, ccliNumber, lyrics, sequence };
}
