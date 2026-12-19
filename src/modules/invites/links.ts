// Invite links + QR codes (docs/07 § 111): make or find a thing's short
// link, and turn a code back into where it opens.
import "server-only";
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { siteOrigin } from "@/lib/site-origin";
import {
	CODE_RE,
	type InviteKind,
	invitePath,
	inviteUrl,
	isInviteKind,
	newCode,
} from "./rules";

export type Invite = {
	url: string;
	code: string;
	opens: number;
	/** QR module grid for the browser to draw ("1" = dark). */
	size: number;
	bits: string;
};

/** The QR grid for any address. */
export function qrGrid(url: string): { size: number; bits: string } {
	const { modules } = QRCode.create(url, { errorCorrectionLevel: "M" });
	let bits = "";
	for (let i = 0; i < modules.data.length; i++)
		bits += modules.data[i] ? "1" : "0";
	return { size: modules.size, bits };
}

/**
 * A thing's invite link, made the first time it's asked for. Only call
 * after the viewer passed the read check for that thing.
 */
export async function getInvite(
	kind: InviteKind,
	targetId: string,
	origin?: string,
): Promise<Invite> {
	const link = await findOrMake(kind, targetId);
	const url = inviteUrl(origin ?? (await siteOrigin()), link.code);
	return { url, code: link.code, opens: link.opens, ...qrGrid(url) };
}

async function findOrMake(
	kind: InviteKind,
	targetId: string,
): Promise<{ code: string; opens: number }> {
	const found = await db.inviteLink.findUnique({
		where: { kind_targetId: { kind, targetId } },
		select: { code: true, opens: true },
	});
	if (found) return found;
	for (let i = 0; i < 6; i++) {
		try {
			return await db.inviteLink.create({
				data: { code: newCode(randomBytes), kind, targetId },
				select: { code: true, opens: true },
			});
		} catch (err) {
			if (
				!(err instanceof Prisma.PrismaClientKnownRequestError) ||
				err.code !== "P2002"
			)
				throw err;
			// Someone made it at the same moment, or the code was taken.
			const again = await db.inviteLink.findUnique({
				where: { kind_targetId: { kind, targetId } },
				select: { code: true, opens: true },
			});
			if (again) return again;
		}
	}
	throw new Error("Could not make an invite link");
}

/** Where a code opens (and count the visit), or null. */
export async function openInvite(code: string): Promise<string | null> {
	const c = code.toLowerCase();
	if (!CODE_RE.test(c)) return null;
	const link = await db.inviteLink.findUnique({ where: { code: c } });
	if (!link || !isInviteKind(link.kind)) return null;
	let target = link.targetId;
	if (link.kind === "page") {
		// Pages open by their current web address.
		const page = await db.churchPage.findFirst({
			where: { id: link.targetId, deletedAt: null },
			select: { slug: true },
		});
		if (!page) return null;
		target = page.slug;
	}
	await db.inviteLink.update({
		where: { code: c },
		data: { opens: { increment: 1 } },
	});
	return invitePath(link.kind, target);
}

/** The card's props for the members app (no code, no open count). */
export async function memberInvite(
	kind: InviteKind,
	targetId: string,
): Promise<{ url: string; size: number; bits: string }> {
	const { url, size, bits } = await getInvite(kind, targetId);
	return { url, size, bits };
}
