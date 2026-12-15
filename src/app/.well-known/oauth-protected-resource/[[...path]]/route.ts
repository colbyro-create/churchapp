// Tells Claude where to sign in for the leader-app connector (RFC 9728,
// docs/07 § 105). Answers both /.well-known/oauth-protected-resource and
// /.well-known/oauth-protected-resource/api/mcp.

import { protectedResourceMetadata } from "@/modules/assistant/auth";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
	const origin = new URL(req.url).origin;
	return Response.json(protectedResourceMetadata(origin), {
		headers: {
			"Cache-Control": "public, max-age=300",
			"Access-Control-Allow-Origin": "*",
		},
	});
}
