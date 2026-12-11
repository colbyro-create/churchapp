// The digital invite card's QR code (docs/07 § 50): the church website, as
// an SVG path drawn on the server (no client code needed).

import "server-only";
import QRCode from "qrcode";
import { qrPath } from "@/modules/groups/qr-rules";

export type InviteQr = { url: string; size: number; path: string };

export function inviteQr(url: string): InviteQr {
	const { modules } = QRCode.create(url, { errorCorrectionLevel: "M" });
	let bits = "";
	for (let i = 0; i < modules.data.length; i++)
		bits += modules.data[i] ? "1" : "0";
	return { url, size: modules.size, path: qrPath(modules.size, bits) };
}
