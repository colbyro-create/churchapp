// Online giving link (docs/07 § 33–34). The church gives through Planning
// Center Giving (pastor, Dec 10 2026); giving happens on Church Center's
// secure page and we only link to it — never store card data. Set
// GIVING_URL in Vercel (https://heartcitytx.churchcenter.com/giving); until
// then the Giving tab says online giving is coming soon.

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
