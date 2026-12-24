// Built-in media library folders (docs/07 § 126). Server-only helper,
// not a server action: no user input, no permission of its own.

import "server-only";
import { db } from "@/lib/db";
import { BACKDROPS_FOLDER, BUILT_IN_FOLDERS } from "./library-rules";

/** Make the four built-in folders (fixed ids) and file older uploads in
 * Backdrops. Safe to call on every visit. */
export async function ensureMediaFolders(): Promise<void> {
	const have = await db.presentMediaFolder.findMany({
		where: { id: { in: BUILT_IN_FOLDERS.map((f) => f.id) } },
		select: { id: true },
	});
	if (have.length < BUILT_IN_FOLDERS.length) {
		const ids = new Set(have.map((h) => h.id));
		await db.presentMediaFolder.createMany({
			data: BUILT_IN_FOLDERS.filter((f) => !ids.has(f.id)),
			skipDuplicates: true,
		});
	}
	await db.presentBackdrop.updateMany({
		where: { folderId: null },
		data: { folderId: BACKDROPS_FOLDER },
	});
}
