// Short-lived signed link for a stored picture (profile photo, event
// graphic), or null (none / storage off / signing failed). Only call after
// the viewer passed the read check for whatever the picture belongs to.
import "server-only";
import { isStorageConfigured, signDownload } from "./s3";

export async function signedImageUrl(
	key: string | null | undefined,
): Promise<string | null> {
	if (!key || !isStorageConfigured()) return null;
	try {
		return await signDownload(key);
	} catch (err) {
		console.error("[storage] could not sign picture link", err);
		return null;
	}
}

/** Sign many keys at once (signing is local; no network). */
export async function signedImageUrls(
	keys: (string | null | undefined)[],
): Promise<Map<string, string>> {
	const unique = [...new Set(keys.filter((k): k is string => !!k))];
	const urls = await Promise.all(unique.map((k) => signedImageUrl(k)));
	const out = new Map<string, string>();
	unique.forEach((k, i) => {
		const u = urls[i];
		if (u) out.set(k, u);
	});
	return out;
}
