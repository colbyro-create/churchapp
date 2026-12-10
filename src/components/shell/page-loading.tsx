// Shown the moment someone taps a link, while the next page loads
// (docs/07 § 40). Without it the old page just sits there and the tap
// feels ignored.

export function PageLoading({
	warm = false,
	cards = 3,
}: {
	/** Congregation app (light, warm cards). */
	warm?: boolean;
	cards?: number;
}) {
	const block = warm ? "bg-[#0B2E36]/10" : "bg-foreground/10";
	const card = warm
		? "hc-card p-5"
		: "rounded-3xl border border-border bg-card/60 p-5";
	return (
		<div
			role="status"
			aria-live="polite"
			className="flex animate-pulse flex-col gap-5"
		>
			<span className="sr-only">Loading…</span>
			<div className={`h-8 w-48 rounded-xl ${block}`} />
			{Array.from({ length: cards }, (_, i) => `card-${i}`).map((key) => (
				<div key={key} className={`${card} flex flex-col gap-3`}>
					<div className={`h-5 w-1/3 rounded-lg ${block}`} />
					<div className={`h-4 w-full rounded-lg ${block}`} />
					<div className={`h-4 w-2/3 rounded-lg ${block}`} />
				</div>
			))}
		</div>
	);
}
