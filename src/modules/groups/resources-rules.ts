// Pure rules for group resources (docs/07 § 41): which files are allowed,
// how they're named in storage, and who sees what. No I/O.

export const MAX_RESOURCE_BYTES = 25 * 1024 * 1024;

/** Allowed file types: extension → the content type we store and serve. */
export const RESOURCE_TYPES: Record<string, string> = {
	pdf: "application/pdf",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	png: "image/png",
	heic: "image/heic",
	webp: "image/webp",
	doc: "application/msword",
	docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	xls: "application/vnd.ms-excel",
	xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	ppt: "application/vnd.ms-powerpoint",
	pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
	key: "application/vnd.apple.keynote",
	pages: "application/vnd.apple.pages",
	txt: "text/plain",
	mp3: "audio/mpeg",
	m4a: "audio/mp4",
};

/** For the file picker's `accept` attribute. */
export const RESOURCE_ACCEPT = Object.keys(RESOURCE_TYPES)
	.map((e) => `.${e}`)
	.join(",");

export function extensionOf(fileName: string): string {
	const m = /\.([a-z0-9]{1,8})$/i.exec(fileName.trim());
	return m ? m[1].toLowerCase() : "";
}

/**
 * Check a file before upload. The content type comes from the extension,
 * not from the browser, so what's stored always matches the allow-list.
 */
export function checkResourceFile(
	fileName: string,
	size: number,
):
	| { ok: true; ext: string; contentType: string }
	| { ok: false; message: string } {
	const ext = extensionOf(fileName);
	const contentType = RESOURCE_TYPES[ext];
	if (!contentType) {
		return {
			ok: false,
			message:
				"That kind of file can't be added. Try a PDF, picture, Word, Excel, PowerPoint, text or audio file.",
		};
	}
	if (!Number.isInteger(size) || size <= 0) {
		return { ok: false, message: "That file is empty." };
	}
	if (size > MAX_RESOURCE_BYTES) {
		return { ok: false, message: "Files can be up to 25 MB." };
	}
	return { ok: true, ext, contentType };
}

/** Storage key for a group's file. Random, so names never collide or leak. */
export function resourceKey(groupId: string, id: string, ext: string): string {
	return `group-resources/${groupId}/${id}.${ext}`;
}

/** A key we handed out for this group (guards the "save" step). */
export function isKeyForGroup(key: string, groupId: string): boolean {
	const prefix = `group-resources/${groupId}/`;
	return (
		key.startsWith(prefix) &&
		/^[a-z0-9-]+\.[a-z0-9]{1,8}$/i.test(key.slice(prefix.length))
	);
}

/** File name for the download, without characters that break headers. */
export function downloadName(fileName: string): string {
	const cleaned = Array.from(fileName)
		.filter((c) => {
			const code = c.charCodeAt(0);
			return code >= 32 && code !== 127 && !'"\\/'.includes(c);
		})
		.join("")
		.trim()
		.slice(0, 120);
	return cleaned || "file";
}

export function canSeeResource(
	visibility: "members" | "leaders",
	access: { see: boolean; lead: boolean },
): boolean {
	return visibility === "leaders" ? access.lead : access.see;
}

export function formatBytes(n: number): string {
	if (n < 1024) return `${n} B`;
	if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
	return `${(n / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB`;
}
