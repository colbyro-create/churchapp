// Classes for a link or button inside <Menu>. Kept out of menu.tsx (a
// client module) so server components get the real string, not a client
// reference.
export const menuItem =
	"flex w-full items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-left hover:bg-accent";
