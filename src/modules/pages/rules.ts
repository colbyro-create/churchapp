// Announcements & pages (docs/07 § 110): pure rules, no database.

export type Segment = { text: string; href?: string };
/** Paragraph = lines; each line = text and link pieces. */
export type Paragraph = Segment[][];

const URL_RE = /(https?:\/\/[^\s<>"')]+[^\s<>"').,;:!?])/g;

/** Short web address from a title: "Christmas Eve!" → "christmas-eve". */
export function slugify(title: string): string {
	return (
		title
			.toLowerCase()
			.normalize("NFKD")
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "")
			.slice(0, 60)
			.replace(/-+$/, "") || "page"
	);
}

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The first free slug: "vbs", then "vbs-2", "vbs-3"… */
export function freeSlug(base: string, taken: Set<string>): string {
	if (!taken.has(base)) return base;
	for (let n = 2; ; n++) {
		const s = `${base.slice(0, 56)}-${n}`;
		if (!taken.has(s)) return s;
	}
}

/**
 * Plain text → paragraphs. Blank lines start a paragraph; single line
 * breaks stay; web addresses (http/https only) become links.
 */
export function parseBody(body: string): Paragraph[] {
	return body
		.replace(/\r\n?/g, "\n")
		.split(/\n\s*\n/)
		.map((p) => p.trim())
		.filter(Boolean)
		.map((p) => p.split("\n").map(lineSegments));
}

function lineSegments(line: string): Segment[] {
	const out: Segment[] = [];
	let last = 0;
	for (const m of line.matchAll(URL_RE)) {
		const at = m.index ?? 0;
		if (at > last) out.push({ text: line.slice(last, at) });
		out.push({ text: m[0], href: m[0] });
		last = at + m[0].length;
	}
	if (last < line.length) out.push({ text: line.slice(last) });
	return out;
}

/** A button link: https://…, http://…, or a path in this app ("/my/…"). */
export function isSafeLink(url: string): boolean {
	if (/^\/(?!\/)[\w\-./?=&%#]*$/.test(url)) return true;
	try {
		const u = new URL(url);
		return u.protocol === "https:" || u.protocol === "http:";
	} catch {
		return false;
	}
}

/** On Home right now: Public, ticked for Home, and inside its dates. */
export function onHomeNow(
	p: {
		visibility: "private" | "link" | "public";
		onHome: boolean;
		homeFrom: Date | null;
		homeUntil: Date | null;
	},
	now: Date,
): boolean {
	if (p.visibility !== "public" || !p.onHome) return false;
	if (p.homeFrom && now < p.homeFrom) return false;
	if (p.homeUntil && now > p.homeUntil) return false;
	return true;
}
