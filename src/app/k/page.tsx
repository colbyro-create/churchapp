// Typed sticker number (docs/07 § 138): /k?code=4827 → the sticker page.
import { redirect } from "next/navigation";
import { cleanSticker } from "@/modules/attendance/sticker-rules";

export const dynamic = "force-dynamic";

export default async function StickerTyped({
	searchParams,
}: {
	searchParams: Promise<{ code?: string }>;
}) {
	const { code } = await searchParams;
	redirect(`/my/check-in/sticker/${cleanSticker(code ?? "") ?? "0000"}`);
}
