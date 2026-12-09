// Database side of the sign-in attempt limiter. Rules: ./rate-limit.ts.
import "server-only";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import {
	ATTEMPT_RULES,
	type AttemptDecision,
	type AuthAttemptKind,
	clientIpFrom,
	decideAttempt,
	windowStart,
} from "./rate-limit";

export async function currentClientIp(): Promise<string | null> {
	return clientIpFrom(await headers());
}

/** May this email / address try `kind` right now? */
export async function checkAuthAttempt(
	kind: AuthAttemptKind,
	email: string,
	ip: string | null,
	now: Date = new Date(),
): Promise<AttemptDecision> {
	const since = windowStart(kind, now);
	const base = {
		kind,
		createdAt: { gte: since },
		...(ATTEMPT_RULES[kind].counts === "failures" ? { succeeded: false } : {}),
	};
	const byEmail = { ...base, email: email.toLowerCase() };
	const [emailCount, ipCount, oldestEmail, oldestIp] = await Promise.all([
		db.authAttempt.count({ where: byEmail }),
		ip ? db.authAttempt.count({ where: { ...base, ip } }) : 0,
		db.authAttempt.findFirst({
			where: byEmail,
			orderBy: { createdAt: "asc" },
			select: { createdAt: true },
		}),
		ip
			? db.authAttempt.findFirst({
					where: { ...base, ip },
					orderBy: { createdAt: "asc" },
					select: { createdAt: true },
				})
			: null,
	]);
	const rule = ATTEMPT_RULES[kind];
	// Use the oldest attempt of whichever limit is actually hit.
	const oldestAt =
		emailCount >= rule.perEmail
			? (oldestEmail?.createdAt ?? null)
			: (oldestIp?.createdAt ?? null);
	return decideAttempt(kind, { emailCount, ipCount, oldestAt }, now);
}

export async function recordAuthAttempt(
	kind: AuthAttemptKind,
	email: string,
	ip: string | null,
	succeeded: boolean,
): Promise<void> {
	try {
		await db.authAttempt.create({
			data: { kind, email: email.toLowerCase(), ip, succeeded },
		});
	} catch (err) {
		// Never block a sign-in because the record couldn't be written.
		console.error("[auth] could not record attempt", err);
	}
}
