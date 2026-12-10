// QR code join (docs/07 § 45). Pure — no I/O.

/**
 * The address a group's QR code opens: the group's page in the members app.
 * On the leader app's address (leaders.…) it points at the members app's
 * (my.…) instead, so people land in the app made for them.
 */
export function groupJoinUrl(origin: string, groupId: string): string {
	let base = origin.replace(/\/+$/, "");
	try {
		const u = new URL(base);
		if (u.hostname.startsWith("leaders.")) {
			u.hostname = `my.${u.hostname.slice("leaders.".length)}`;
		}
		base = u.origin;
	} catch {
		// Leave a malformed origin as it is.
	}
	return `${base}/my/groups/${encodeURIComponent(groupId)}?ref=qr`;
}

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
