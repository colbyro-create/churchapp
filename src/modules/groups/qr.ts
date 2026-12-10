// QR code join (docs/07 § 45): the code for a group, as a module grid the
// browser draws (on screen and into the downloadable poster).

import "server-only";
import QRCode from "qrcode";
import { siteOrigin } from "@/lib/site-origin";
import { groupJoinUrl } from "./qr-rules";

export type GroupQr = { url: string; size: number; bits: string };

export async function groupQr(groupId: string): Promise<GroupQr> {
	const url = groupJoinUrl(await siteOrigin(), groupId);
	const { modules } = QRCode.create(url, { errorCorrectionLevel: "M" });
	let bits = "";
	for (let i = 0; i < modules.data.length; i++)
		bits += modules.data[i] ? "1" : "0";
	return { url, size: modules.size, bits };
}
