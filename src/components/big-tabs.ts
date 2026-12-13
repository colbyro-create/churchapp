// Big tab styles (docs/07 § 75): tall, rounded, easy to tap on an iPad.
// A plain module so server pages and client components can both use it.

/** The row the tabs sit in: one line that swipes sideways on a phone. */
export const bigTabsRow =
	"-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0";

/** One tab. `on` = the page you're on. */
export function bigTab(on: boolean, extra = ""): string {
	return `inline-flex h-12 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-5 font-semibold text-base transition active:scale-[0.98] ${
		on
			? "bg-hc-teal-dark text-white shadow-sm dark:bg-hc-teal dark:text-hc-deep"
			: "border border-border bg-card text-foreground hover:bg-muted"
	} ${extra}`;
}

/** A tab that isn't built yet. */
export const bigTabSoon =
	"inline-flex h-12 shrink-0 cursor-default items-center gap-2 whitespace-nowrap rounded-full border border-border border-dashed px-5 font-semibold text-base text-muted-foreground";

/** A link that should look like a big button (no more small "text →" links). */
export const pillLink =
	"inline-flex h-11 w-fit shrink-0 items-center gap-2 rounded-full border border-border bg-card px-5 font-semibold text-base text-foreground hover:bg-muted [&_svg]:size-5";
