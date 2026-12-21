// Members app: friendly note when "Edit my info" couldn't save (?error=…).

const MESSAGES: Record<string, string> = {
	check:
		"Something in the form needs another look. Check the dates and email, then save again.",
	access: "You can only change your own info here.",
	unknown: "We couldn't save that just now. Please try again in a minute.",
};

export function SaveError({ code }: { code?: string }) {
	if (!code) return null;
	const text = MESSAGES[code] ?? MESSAGES.unknown;
	return (
		<p
			role="alert"
			className="rounded-2xl border border-hc-coral/40 bg-hc-coral/10 px-4 py-3 text-base"
		>
			{text}
		</p>
	);
}
