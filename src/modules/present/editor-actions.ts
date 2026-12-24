// Server actions for editing inside the Present operator (docs/07 § 128).
// Thin wrappers: who's asking → the existing `_verbNoun` functions (which
// check permission and validate) → a result the browser can use.
//   • slides, song words, song links: present.edit
//   • adding / moving plan items: serviceplan.edit_order

"use server";

import { revalidatePath } from "next/cache";
import { type ActionResult, toActionError } from "@/lib/actions/result";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import {
	_addPlanItem,
	_movePlanItem,
} from "@/modules/service-planning/items/actions";
import {
	_createSongForItem,
	_linkItemSong,
	_saveItemSlides,
	_saveSongWords,
} from "./actions";

async function call<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
	try {
		const data = await fn();
		revalidatePath("/present", "layout");
		revalidatePath("/slides", "layout");
		revalidatePath("/services", "layout");
		return { ok: true, data };
	} catch (err) {
		return toActionError(err);
	}
}

export async function saveItemAction(input: unknown) {
	const user = await getCurrentUser();
	return call(() => _saveItemSlides(user, input));
}

export async function saveSongWordsAction(input: unknown) {
	const user = await getCurrentUser();
	return call(() => _saveSongWords(user, input));
}

export async function linkSongAction(input: unknown) {
	const user = await getCurrentUser();
	return call(() => _linkItemSong(user, input));
}

export async function newSongForItemAction(planItemId: string) {
	const user = await getCurrentUser();
	return call(() => _createSongForItem(user, { id: planItemId }));
}

/** Add a song / scripture / words / heading at the end of the service. */
export async function addItemAction(input: {
	planId: string;
	itemType: "song" | "scripture" | "segment" | "header";
	title: string;
	refScripture?: string | null;
	refSongId?: string | null;
	body?: string | null;
	translation?: "ESV" | "NIV" | null;
}): Promise<ActionResult<{ id: string }>> {
	const user = await getCurrentUser();
	return call(async () => {
		const row = await _addPlanItem(user, {
			planId: input.planId,
			itemType: input.itemType,
			title: input.title,
			refScripture: input.refScripture ?? null,
			refSongId: input.refSongId ?? null,
		});
		if (input.body && input.itemType !== "song" && input.itemType !== "header")
			await _saveItemSlides(user, {
				planItemId: row.id,
				body: input.body,
				translation: input.translation ?? null,
			});
		return row;
	});
}

export async function moveItemAction(input: { id: string; toIndex: number }) {
	const user = await getCurrentUser();
	return call(() => _movePlanItem(user, input));
}
