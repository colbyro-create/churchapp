// Online giving (docs/07 § 33–34, § 82). The church gives through Planning
// Center Giving (pastor, Dec 10 2026; confirmed Dec 13 2026). Giving happens
// on Church Center's secure page, opened in a window over our app (Church
// Center's own "modal" script) — we never see or store card or bank details.
// GIVING_URL in Vercel can point somewhere else; otherwise we use the
// church's Church Center giving page.

/** Heart City's Church Center giving page (Planning Center subdomain heartcitytx). */
export const CHURCH_CENTER_GIVING =
	"https://heartcitytx.churchcenter.com/giving";

/** Church Center's script that opens its pages in a window over ours. */
export const CHURCH_CENTER_MODAL_SCRIPT =
	"https://js.churchcenter.com/modal/v1";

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

/** The link the Give button uses: GIVING_URL when set, else Church Center. */
export function churchGivingUrl(
	raw: string | undefined = process.env.GIVING_URL,
): string {
	return givingUrl(raw) ?? CHURCH_CENTER_GIVING;
}

/** True for a Church Center page, which can open in the in-app window. */
export function isChurchCenter(url: string): boolean {
	try {
		const host = new URL(url).hostname;
		return host === "churchcenter.com" || host.endsWith(".churchcenter.com");
	} catch {
		return false;
	}
}

export type GivingFund = { slug: string; name: string; text: string };

/**
 * Funds shown as quick picks (Planning Center Giving funds open to everyone,
 * Dec 13 2026). Merchandise and Market Days are left off — they're for
 * purchases, not gifts. Church Center's form still lists every fund.
 */
export const GIVING_FUNDS: GivingFund[] = [
	{ slug: "tithe", name: "Tithe", text: "Used where it's needed most" },
	{ slug: "offering", name: "Offering", text: "Above and beyond the tithe" },
	{
		slug: "youth-con-sponsorship",
		name: "Youth Con Sponsorship",
		text: "Send a student to youth conference ($250 each)",
	},
	{ slug: "youth", name: "Youth", text: "Heart City Youth" },
	{ slug: "children", name: "Children", text: "Kids ministry" },
];

/**
 * A Church Center link that opens the gift form on one fund:
 * …/giving → …/giving/to/<slug>. Other giving links are returned as they are.
 */
export function fundGivingUrl(base: string, slug: string): string {
	if (!isChurchCenter(base) || !/^[a-z0-9-]+$/.test(slug)) return base;
	const u = new URL(base);
	return `${u.origin}/giving/to/${slug}`;
}
