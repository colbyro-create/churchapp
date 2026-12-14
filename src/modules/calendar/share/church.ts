/** Public church details printed on share images. */
export const CHURCH_INFO = {
	city: "Angleton, TX",
	address: "1280 Hospital Dr, Angleton",
	website: "heartcitychurch.net",
	serviceTimes: "Sundays at 10 AM",
};

/** The regular Sunday service time (church time zone), used for the
 *  members Home countdown when no service plan is made yet. */
export const SUNDAY_SERVICE = { hour: 10, minute: 0 };

export const SHARE_FORMATS = {
	post: {
		width: 1080,
		height: 1350,
		label: "Post (4×5)",
		file: "Calendar-Post-4x5",
	},
	story: {
		width: 1080,
		height: 1920,
		label: "Story (9×16)",
		file: "Story-9x16",
	},
	slide: {
		width: 1920,
		height: 1080,
		label: "Slide (16×9)",
		file: "Announcement-Slide-16x9",
	},
} as const;
export type ShareFormat = keyof typeof SHARE_FORMATS;

export function isShareFormat(v: string | null | undefined): v is ShareFormat {
	return v === "post" || v === "story" || v === "slide";
}
