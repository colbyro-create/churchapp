// Only allow same-site relative paths as post-sign-in destinations, so a
// crafted ?next= link can't bounce someone to another website.
export function safeNextPath(value: unknown, fallback = "/"): string {
	if (typeof value !== "string") return fallback;
	if (!value.startsWith("/") || value.startsWith("//")) return fallback;
	if (value.includes("\\") || /[\r\n]/.test(value)) return fallback;
	if (value.startsWith("/auth/") || value.startsWith("/sign-in"))
		return fallback;
	return value;
}
