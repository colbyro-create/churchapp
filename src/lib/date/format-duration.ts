// Human-readable duration formatting for order-of-service runtimes.
//
// Conventions:
//  • `<1s` returns "0s"
//  • under a minute → "42s"
//  • under an hour → "3m" (seconds dropped; the domain is minutes of runtime)
//  • an hour or more → "1h 5m"
// Inputs are assumed to be non-negative integers (Zod clamps at the action
// boundary); this function does not validate.

export function formatDuration(seconds: number): string {
	if (seconds <= 0) return "0s";
	const totalMinutes = Math.floor(seconds / 60);
	const remSeconds = seconds % 60;

	if (totalMinutes === 0) return `${remSeconds}s`;

	const hours = Math.floor(totalMinutes / 60);
	const minutes = totalMinutes % 60;

	if (hours === 0) return `${totalMinutes}m`;
	return `${hours}h ${minutes}m`;
}

/** Sum `durationSeconds` values, ignoring nulls. */
export function sumDurations(
	items: ReadonlyArray<{ durationSeconds: number | null }>,
): number {
	return items.reduce((acc, i) => acc + (i.durationSeconds ?? 0), 0);
}
