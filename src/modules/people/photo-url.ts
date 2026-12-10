// Short-lived signed link for a stored photo, or null (no photo / storage
// off / signing failed). Only call after the viewer passed the read check.
import "server-only";
import { signedImageUrl } from "@/lib/storage/image-url";

export async function photoUrl(key: string | null): Promise<string | null> {
	return signedImageUrl(key);
}
