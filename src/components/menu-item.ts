// Classes for a link or button inside <Menu>. Kept out of menu.tsx (a
// client module) so server components get the real string, not a client
// reference.
export const menuItem =
	"flex min-h-11 w-full items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-left text-base hover:bg-accent";

/** The big pill button that opens a <Menu> (Actions, ⚙ …) (docs/07 § 76). */
export const menuButton =
	"h-12 rounded-full border border-border bg-card px-5 font-semibold text-base shadow-xs hover:bg-muted";
/** Same, filled (e.g. "Add team"). */
export const menuButtonPrimary =
	"h-12 rounded-full bg-primary px-5 font-semibold text-base text-primary-foreground hover:bg-primary/90";
