/** Public church details printed on share images. */
export const CHURCH_INFO = {
	city: "Angleton, TX",
	address: "1280 Hospital Dr, Angleton",
	website: "heartcitychurch.net",
	email: "info@heartcitychurch.net",
	serviceTimes: "Sundays at 10 AM",
};

/** The regular Sunday service time (church time zone), used for the
 *  members Home countdown when no service plan is made yet. */
export const SUNDAY_SERVICE = { hour: 10, minute: 0 };

/** One graphic: a month calendar sized for a Facebook post (4×5, also
 *  right for Instagram) — docs/07 § 136. */
export const SHARE_FORMATS = {
	post: {
		width: 1080,
		height: 1350,
		label: "Facebook post (1080 × 1350)",
		file: "Calendar-Facebook",
	},
} as const;
export type ShareFormat = keyof typeof SHARE_FORMATS;

export function isShareFormat(v: string | null | undefined): v is ShareFormat {
	return v === "post";
}
