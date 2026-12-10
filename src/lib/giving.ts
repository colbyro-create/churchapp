// Online giving link (docs/07 § 33). Giving itself happens on Overflow's
// secure page (PROJECT_ROADMAP: never store card data) — we only link to it.
// Set GIVING_URL in Vercel to the church's Overflow giving page; until then
// the Giving tab says online giving is coming soon.

/** The giving link, only if it's a proper https:// address. */
export function givingUrl(
	raw: string | undefined = process.env.GIVING_URL,
): string | null {
	if (!raw) return null;
	try {
		const url = new URL(raw.trim());
		return url.protocol === "https:" ? url.toString() : null;
	} catch {
		return null;
	}
}
