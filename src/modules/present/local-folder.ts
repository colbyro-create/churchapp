// "This computer" media (docs/07 § 130): big videos stay in a folder on the
// Sunday computer, the way ProPresenter keeps media on the hard drive. The
// browser (Chrome / Edge) reads the folder; nothing is uploaded or stored on
// our servers. Pure helpers — the browser part is components/local-folder.ts.

export type LocalKind = "image" | "video";

const IMAGE = new Set(["jpg", "jpeg", "png", "gif", "webp", "avif"]);
// Chrome plays H.264 / HEVC .mp4 and .mov, plus .m4v and .webm.
const VIDEO = new Set(["mp4", "m4v", "mov", "webm"]);

/** Picture, video, or something we skip (documents, hidden files). */
export function localKind(fileName: string): LocalKind | null {
	if (fileName.startsWith(".")) return null;
	const dot = fileName.lastIndexOf(".");
	if (dot < 1) return null;
	const ext = fileName.slice(dot + 1).toLowerCase();
	if (IMAGE.has(ext)) return "image";
	if (VIDEO.has(ext)) return "video";
	return null;
}

/** "Easter Opener.mp4" → "Easter Opener". */
export function displayName(fileName: string): string {
	const dot = fileName.lastIndexOf(".");
	return dot > 0 ? fileName.slice(0, dot) : fileName;
}

/** Stable id for a file inside the folder (its path), never clashing with
 * library ids. */
export function localId(path: string): string {
	return `local:${path}`;
}

export function isLocalId(id: string): boolean {
	return id.startsWith("local:");
}

export type LocalEntry = { path: string; folder: string; name: string };

/**
 * Group files into strip tabs: files straight in the chosen folder go under
 * its own name; each sub-folder (one level down) becomes its own tab.
 * Sorted by name, numbers in order ("2 Intro" before "10 Outro").
 */
export function groupLocal(
	root: string,
	entries: LocalEntry[],
): { name: string; entries: LocalEntry[] }[] {
	const by = new Map<string, LocalEntry[]>();
	for (const e of entries) {
		if (!localKind(e.name)) continue;
		const key = e.folder || root;
		by.set(key, [...(by.get(key) ?? []), e]);
	}
	const cmp = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
	return [...by.entries()]
		.sort(([a], [b]) => (a === root ? -1 : b === root ? 1 : cmp.compare(a, b)))
		.map(([name, list]) => ({
			name,
			entries: [...list].sort((a, b) => cmp.compare(a.name, b.name)),
		}));
}
