// Invite links + QR codes (docs/07 § 111). Pure — no I/O.

export const INVITE_KINDS = [
	"event",
	"signup",
	"group",
	"team",
	"form",
	"page",
	"sunday",
	"groupevent",
] as const;
export type InviteKind = (typeof INVITE_KINDS)[number];

export function isInviteKind(v: string): v is InviteKind {
	return (INVITE_KINDS as readonly string[]).includes(v);
}

/** No 0/o, 1/l/i: easy to read off a slide and type. */
const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
export const CODE_LENGTH = 6;
export const CODE_RE = /^[23456789abcdefghjkmnpqrstuvwxyz]{4,12}$/;

/** A random code; `rand` returns bytes (crypto in the app, fixed in tests). */
export function newCode(rand: (n: number) => Uint8Array): string {
	const bytes = rand(CODE_LENGTH);
	let out = "";
	for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
	return out;
}

/**
 * The members app's address for this deployment: on the leader app's
 * address (leaders.…) it becomes my.…, so people land in the app made
 * for them.
 */
export function membersOrigin(origin: string): string {
	const base = origin.replace(/\/+$/, "");
	try {
		const u = new URL(base);
		if (u.hostname.startsWith("leaders.")) {
			u.hostname = `my.${u.hostname.slice("leaders.".length)}`;
		}
		return u.origin;
	} catch {
		return base;
	}
}

export function inviteUrl(origin: string, code: string): string {
	return `${membersOrigin(origin)}/i/${code}`;
}

/**
 * Where an invite opens. Members-app paths: signed-out visitors are sent
 * on to the guest version (events, sign-ups, groups, News) by the proxy,
 * or to sign in first (serve teams need an account).
 */
export function invitePath(kind: InviteKind, target: string): string {
	const t = encodeURIComponent(target);
	switch (kind) {
		case "event":
			return `/my/events/${t}`;
		case "signup":
			return `/my/signups/${t}`;
		case "group":
			return `/my/groups/${t}`;
		case "team":
			return `/my/serving/join?team=${t}`;
		case "form":
			return `/forms/${t}`;
		case "page":
			return `/my/news/${t}`;
		case "sunday":
			return `/sunday/${t}`;
		case "groupevent":
			return `/my/group-events/${t}`;
	}
}

/** The big words on the poster and card. */
export const INVITE_KICKER: Record<InviteKind, string> = {
	event: "You're invited",
	signup: "Scan to sign up",
	group: "Scan to join",
	team: "Come serve with us",
	form: "Scan to fill it in",
	page: "Scan to read more",
	sunday: "You're invited",
	groupevent: "You're invited",
};

/** SVG path for a QR module grid ("1" = dark), one unit per module. */
export function qrPath(size: number, bits: string): string {
	const parts: string[] = [];
	for (let y = 0; y < size; y++) {
		let x = 0;
		while (x < size) {
			if (bits[y * size + x] === "1") {
				let run = 1;
				while (x + run < size && bits[y * size + x + run] === "1") run++;
				parts.push(`M${x} ${y}h${run}v1h-${run}z`);
				x += run;
			} else {
				x++;
			}
		}
	}
	return parts.join("");
}

/** Break a long title into lines that fit, by a rough character budget. */
export function wrapWords(
	text: string,
	maxChars: number,
	maxLines = 3,
): string[] {
	const words = text.trim().split(/\s+/).filter(Boolean);
	const lines: string[] = [];
	let line = "";
	for (const w of words) {
		const next = line ? `${line} ${w}` : w;
		if (next.length > maxChars && line) {
			lines.push(line);
			line = w;
		} else {
			line = next;
		}
	}
	if (line) lines.push(line);
	if (lines.length > maxLines) {
		const kept = lines.slice(0, maxLines);
		kept[maxLines - 1] = `${kept[maxLines - 1]}…`;
		return kept;
	}
	return lines;
}
