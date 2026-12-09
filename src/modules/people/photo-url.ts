// Short-lived signed link for a stored photo, or null (no photo / storage
// off / signing failed). Only call after the viewer passed the read check.
import "server-only";
import { isStorageConfigured, signDownload } from "@/lib/storage/s3";

export async function photoUrl(key: string | null): Promise<string | null> {
	if (!key || !isStorageConfigured()) return null;
	try {
		return await signDownload(key);
	} catch (err) {
		console.error("[storage] could not sign photo link", err);
		return null;
	}
}
