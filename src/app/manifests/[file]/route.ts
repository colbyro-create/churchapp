// GET /manifests/leaders.webmanifest | /manifests/my.webmanifest — one
// manifest per app, so they install as two separate home-screen apps.

import { manifestFor, parseManifestFile } from "@/lib/pwa";

export const dynamic = "force-static";

export function generateStaticParams() {
	return [{ file: "leaders.webmanifest" }, { file: "my.webmanifest" }];
}

export async function GET(
	_req: Request,
	{ params }: { params: Promise<{ file: string }> },
) {
	const app = parseManifestFile((await params).file);
	if (!app) return new Response("Not found", { status: 404 });
	return new Response(JSON.stringify(manifestFor(app)), {
		headers: { "content-type": "application/manifest+json" },
	});
}
