// Online giving (docs/07 § 33–34, § 82). The church gives through Planning
// Center Giving (pastor, Dec 10 2026; confirmed Dec 13 2026). Giving happens
// on Church Center's secure page, opened in a window over our app (Church
// Center's own "modal" script) — we never see or store card or bank details.
// GIVING_URL in Vercel can point somewhere else; otherwise we use the
// church's Church Center giving page.

/** Heart City's Church Center giving page (Planning Center subdomain heartcitytx). */
export const CHURCH_CENTER_GIVING =
	"https://heartcitytx.churchcenter.com/giving";

/** Church Center "My giving" pages (sign in with Planning Center). The giver's
 * donation history and their year-end tax statements live there. */
export const CHURCH_CENTER_GIVING_HISTORY =
	"https://heartcitytx.churchcenter.com/me/giving";
export const CHURCH_CENTER_STATEMENTS =
	"https://heartcitytx.churchcenter.com/me/giving/statements";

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
