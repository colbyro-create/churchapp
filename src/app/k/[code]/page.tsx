// A scanned check-in sticker (docs/07 § 138): the short address printed in
// the sticker's QR code. Opens the members-app sticker page (sign-in first).
import { redirect } from "next/navigation";
import { cleanSticker } from "@/modules/attendance/sticker-rules";

export const dynamic = "force-dynamic";

export default async function StickerShortLink({
	params,
}: {
	params: Promise<{ code: string }>;
}) {
	const { code } = await params;
	redirect(`/my/check-in/sticker/${cleanSticker(code) ?? "0000"}`);
}
