// Called by the members app's view counter (docs/07 § 110) as people move
// between pages. Anyone may call it (signed-out visitors open Link only
// pages too); it only ever adds one to a known kind of page.
"use server";

import { getCurrentUser } from "@/lib/auth/get-current-user";
import { isSignedIn } from "@/lib/auth/signed-in";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { viewKeyFor } from "./keys";
import { countView } from "./record";

export async function recordViewAction(path: unknown): Promise<void> {
	if (typeof path !== "string" || path.length > 300) return;
	let key = viewKeyFor(path);
	if (!key) return;
	try {
		if (key.startsWith("news:")) {
			// Count pages by id so renaming the web address keeps its history.
			const page = await db.churchPage.findFirst({
				where: { slug: key.slice(5), deletedAt: null },
				select: { id: true },
			});
			if (!page) return;
			key = `page:${page.id}`;
		} else if (!(await exists(key))) {
			// Only count real things, so nobody can fill the table with junk.
			return;
		}
		const user = (await isSignedIn()) ? await getCurrentUser() : null;
		const { timezone } = await getChurchPlace();
		await countView(key, user?.id ?? null, timezone);
	} catch (err) {
		// Never let counting break a page.
		console.error("[views] could not count a view", err);
	}
}

/** Events, groups and sign-ups must exist; other kinds are fixed words. */
async function exists(key: string): Promise<boolean> {
	const [kind, id] = key.split(":");
	if (!id) return true;
	if (kind === "event")
		return !!(await db.event.findFirst({
			where: { id, deletedAt: null },
			select: { id: true },
		}));
	if (kind === "group")
		return !!(await db.group.findFirst({
			where: { id },
			select: { id: true },
		}));
	if (kind === "signup")
		return !!(await db.registration.findFirst({
			where: { id },
			select: { id: true },
		}));
	return true;
}
