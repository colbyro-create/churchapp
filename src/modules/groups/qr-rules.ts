// QR code join (docs/07 § 45). Pure — no I/O.

/**
 * The address a group's QR code opens: the group's page in the members app.
 * On the leader app's address (leaders.…) it points at the members app's
 * (my.…) instead, so people land in the app made for them.
 */
export function groupJoinUrl(origin: string, groupId: string): string {
	let base = origin.replace(/\/+$/, "");
	try {
		const u = new URL(base);
		if (u.hostname.startsWith("leaders.")) {
			u.hostname = `my.${u.hostname.slice("leaders.".length)}`;
		}
		base = u.origin;
	} catch {
		// Leave a malformed origin as it is.
	}
	return `${base}/my/groups/${encodeURIComponent(groupId)}?ref=qr`;
}

export { qrPath, wrapWords } from "@/modules/invites/rules";
