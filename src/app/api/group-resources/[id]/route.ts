// Open a group file (docs/07 § 41): check who's asking, then send the
// browser to a short-lived signed link. The bytes never pass through here.
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { isStorageConfigured, signDownload } from "@/lib/storage/s3";
import { getResourceFileForDownload } from "@/modules/groups/resource-queries";
import { downloadName } from "@/modules/groups/resources-rules";

export const dynamic = "force-dynamic";

export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ id: string }> },
) {
	const { id } = await params;
	const user = await getCurrentUser();
	const file = await getResourceFileForDownload(user, id);
	if (!file || !isStorageConfigured()) {
		return new Response("Not found", { status: 404 });
	}
	const url = await signDownload(file.key, 300, downloadName(file.fileName));
	return new Response(null, {
		status: 302,
		headers: { Location: url, "Cache-Control": "no-store" },
	});
}
