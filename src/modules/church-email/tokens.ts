// The secret in each person's "stop these emails" link (docs/07 § 67).
import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";

export const newEmailToken = () => randomBytes(24).toString("base64url");

/** Each person's token, making any that are missing. */
export async function emailTokens(
	personIds: string[],
): Promise<Map<string, string>> {
	const ids = [...new Set(personIds)];
	if (!ids.length) return new Map();
	const rows = await db.person.findMany({
		where: { id: { in: ids } },
		select: { id: true, emailToken: true },
	});
	const out = new Map<string, string>();
	for (const r of rows) {
		let token = r.emailToken;
		if (!token) {
			token = newEmailToken();
			// Only fill an empty one, so two senders can't overwrite each other.
			const done = await db.person.updateMany({
				where: { id: r.id, emailToken: null },
				data: { emailToken: token },
			});
			if (done.count === 0) {
				token =
					(
						await db.person.findUnique({
							where: { id: r.id },
							select: { emailToken: true },
						})
					)?.emailToken ?? null;
			}
		}
		if (token) out.set(r.id, token);
	}
	return out;
}

export const stopLink = (origin: string, token: string) =>
	`${origin}/email-settings/${token}`;
