// Outside links on the members Home (docs/07 § 50). Each can be changed in
// Vercel without a code change; a link that isn't a proper https:// address
// is ignored, and its bubble is hidden until one is set.
// - Connect card + Plan a visit: the church's Planning Center forms (the
//   same ones heartcitychurch.net/connect uses).
// - Merch: the church's Printify store (MERCH_URL; default heartcitychurch.printify.me).
// - Facility rental: our own request form at /rent (docs/07 § 52); set
//   FACILITY_RENTAL_URL only to send people somewhere else instead.

const DEFAULTS = {
	CONNECT_CARD_URL: "https://heartcitytx.churchcenter.com/people/forms/1166315",
	PLAN_VISIT_URL: "https://heartcitytx.churchcenter.com/people/forms/1381987",
	MERCH_URL: "https://heartcitychurch.printify.me",
	FACILITY_RENTAL_URL: "",
} as const;

export type ChurchLinkName = keyof typeof DEFAULTS;

/** Only proper https:// addresses; anything else is treated as unset. */
export function httpsUrl(raw: string | undefined | null): string | null {
	if (!raw?.trim()) return null;
	try {
		const url = new URL(raw.trim());
		return url.protocol === "https:" ? url.toString() : null;
	} catch {
		return null;
	}
}

/** The link to use: the Vercel setting if it's set, else the default. */
export function churchLink(
	name: ChurchLinkName,
	env: Record<string, string | undefined> = process.env,
): string | null {
	const set = env[name];
	return httpsUrl(set?.trim() ? set : DEFAULTS[name]);
}
