import "server-only";
import { headers } from "next/headers";

/** Public origin of this deployment (NEXT_PUBLIC_SITE_URL, else the request host). */
export async function siteOrigin(): Promise<string> {
	const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
	if (configured && URL.canParse(configured)) {
		return new URL(configured).origin;
	}
	const h = await headers();
	const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
	const proto =
		h.get("x-forwarded-proto") ??
		(host.startsWith("localhost") ? "http" : "https");
	return `${proto}://${host}`;
}
