// Open a kids lesson file (docs/07 § 139): check who's asking, then send the
// browser to a short-lived signed link. The bytes never pass through here.
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { isStorageConfigured, signDownload } from "@/lib/storage/s3";
import { downloadName } from "@/modules/groups/resources-rules";
import { getKidsFileForDownload } from "@/modules/kids/queries";

export const dynamic = "force-dynamic";

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ id: string }> },
) {
	const { id } = await params;
	const user = await getCurrentUser();
	const file = await getKidsFileForDownload(user, id);
	if (!file || !isStorageConfigured()) {
		return new Response("Not found", { status: 404 });
	}
	// ?view=1 opens in the browser (videos, PDFs); otherwise it downloads.
	const inline = new URL(request.url).searchParams.get("view") === "1";
	const url = await signDownload(
		file.key,
		600,
		inline ? undefined : downloadName(file.fileName),
	);
	return new Response(null, {
		status: 302,
		headers: { Location: url, "Cache-Control": "no-store" },
	});
}
