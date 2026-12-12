// Tag sizes + what a tag shows (docs/07 § 73). Pure.
//
// Printing is AirPrint from the iPad. Brother QL printers take DK rolls;
// sizes below are the tag as it reads (wide × tall).

export type LabelStockValue = "brother_62x100" | "brother_29x90" | "letter";

export type LabelStock = {
	value: LabelStockValue;
	label: string;
	hint: string;
	/** Tag size, wide × tall, in mm. */
	widthMm: number;
	heightMm: number;
	/** CSS @page size. */
	page: string;
};

export const LABEL_STOCKS: LabelStock[] = [
	{
		value: "brother_62x100",
		label: "Brother QL · 62 × 100 mm (DK-1202)",
		hint: "Big, easy-to-read tags. Best for kids.",
		widthMm: 100,
		heightMm: 62,
		page: "100mm 62mm",
	},
	{
		value: "brother_29x90",
		label: "Brother QL · 29 × 90 mm (DK-1201)",
		hint: "Small address labels. Name and code only fit well.",
		widthMm: 90,
		heightMm: 29,
		page: "90mm 29mm",
	},
	{
		value: "letter",
		label: "Regular paper (letter)",
		hint: "Any printer. Cut the tags out.",
		widthMm: 101.6,
		heightMm: 50.8,
		page: "letter",
	},
];

export const DEFAULT_STOCK: LabelStockValue = "brother_62x100";

export function stockFor(v: unknown): LabelStock {
	return (
		LABEL_STOCKS.find((s) => s.value === v) ?? (LABEL_STOCKS[0] as LabelStock)
	);
}

export function isStock(v: unknown): v is LabelStockValue {
	return LABEL_STOCKS.some((s) => s.value === v);
}

export type LabelKind = "child" | "parent";
export const LABEL_KINDS: LabelKind[] = ["child", "parent"];

export type LabelSettings = {
	showLastName: boolean;
	showRoom: boolean;
	showEvent: boolean;
	showDate: boolean;
	/** Child tags only. */
	showAllergies: boolean;
	message: string | null;
};

export const DEFAULT_LABEL: LabelSettings = {
	showLastName: true,
	showRoom: true,
	showEvent: true,
	showDate: true,
	showAllergies: true,
	message: null,
};

/** The bottom line of a tag: room, event and date as chosen. */
export function footerParts(
	s: LabelSettings,
	v: { room: string | null; eventName: string; day: string },
): { left: string; right: string } {
	return {
		left: s.showRoom ? (v.room ?? "") : "",
		right: [s.showEvent ? v.eventName : null, s.showDate ? v.day : null]
			.filter(Boolean)
			.join(" · "),
	};
}

/** CSS for printing: one tag per label, sized to the roll. */
export function printCss(stock: LabelStock): string {
	const tag = `width:${stock.widthMm}mm;height:${stock.heightMm}mm;`;
	if (stock.value === "letter")
		return `.hc-tag{${tag}}@media print{@page{size:letter;margin:0.4in}.hc-tags-sheet{display:flex!important;flex-wrap:wrap;gap:0.15in}.hc-tag{break-after:auto;page-break-after:auto;border:1px dashed #999}}`;
	return `.hc-tag{${tag}}@media print{@page{size:${stock.page};margin:0}.hc-tag{width:${stock.widthMm}mm;height:${stock.heightMm}mm;padding:3mm 4mm}}`;
}

/** Cookie naming the station this iPad is (read when printing tags). */
export const STATION_COOKIE = "hc-station";
