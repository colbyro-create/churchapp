// "18 and under" = protected child (docs/07). Birthdates are calendar dates
// stored at midnight UTC, so the cutoff is computed in UTC too.

/**
 * People born AFTER this date are 18 or younger on `today`. Someone born on
 * the cutoff itself turns 19 today, so they're an adult.
 * (Feb 29 `today` maps to Mar 1 of the cutoff year via Date.UTC overflow,
 * which is the conservative direction.)
 */
export function minorBirthdateCutoff(today: Date): Date {
	return new Date(
		Date.UTC(
			today.getUTCFullYear() - 19,
			today.getUTCMonth(),
			today.getUTCDate(),
		),
	);
}

/** Prisma `where` fragment: only people who are NOT protected minors. */
export function notMinorWhere(today: Date) {
	return {
		OR: [
			{ birthdate: null },
			{ birthdate: { lte: minorBirthdateCutoff(today) } },
		],
	};
}
