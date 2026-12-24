// Backdrop files for Heart City Present (docs/07 § 125). Pure.
// Pictures and looping videos go straight from the browser to private
// storage with a signed link, then are checked before they're saved.

/** Default limit (Supabase Free); see library-rules `maxUploadBytes`. */
export const MAX_BACKDROP_BYTES = 50 * 1024 * 1024;
export const BACKDROP_TYPES: Record<
	string,
	{ kind: "image" | "video"; contentType: string }
> = {
	jpg: { kind: "image", contentType: "image/jpeg" },
	jpeg: { kind: "image", contentType: "image/jpeg" },
	png: { kind: "image", contentType: "image/png" },
	webp: { kind: "image", contentType: "image/webp" },
	mp4: { kind: "video", contentType: "video/mp4" },
	m4v: { kind: "video", contentType: "video/mp4" },
	mov: { kind: "video", contentType: "video/quicktime" },
	webm: { kind: "video", contentType: "video/webm" },
};

const ext = (name: string) =>
	(/\.([a-z0-9]+)$/i.exec(name.trim())?.[1] ?? "").toLowerCase();

export function checkBackdropFile(
	fileName: string,
	size: number,
	maxBytes: number = MAX_BACKDROP_BYTES,
):
	| { ok: true; ext: string; kind: "image" | "video"; contentType: string }
	| { ok: false; message: string } {
	const e = ext(fileName);
	const t = BACKDROP_TYPES[e];
	if (!t) {
		return {
			ok: false,
			message: "Choose a picture (JPG, PNG, WebP) or a video (MP4, MOV, WebM).",
		};
	}
	if (!Number.isFinite(size) || size <= 0) {
		return { ok: false, message: "That file is empty." };
	}
	if (size > maxBytes) {
		return {
			ok: false,
			message: `That file is over ${Math.round(maxBytes / 1024 / 1024)} MB. Try a shorter or smaller version.`,
		};
	}
	return { ok: true, ext: e === "jpeg" ? "jpg" : e, ...t };
}

export function backdropKey(id: string, extension: string): string {
	return `present/backdrops/${id}.${extension}`;
}

/** Only keys this feature made. */
export function isBackdropKey(key: string): boolean {
	return /^present\/backdrops\/[0-9a-f-]{36}\.(jpg|png|webp|mp4|m4v|mov|webm)$/.test(
		key,
	);
}

export function backdropType(key: string) {
	return BACKDROP_TYPES[ext(key)] ?? null;
}

/** A tidy default name from the file name ("ocean-loop_4k.mp4" → "Ocean loop 4k"). */
export function nameFromFile(fileName: string): string {
	const base = fileName
		.replace(/\.[a-z0-9]+$/i, "")
		.replace(/[_-]+/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 80);
	return base ? base[0].toUpperCase() + base.slice(1) : "Backdrop";
}
