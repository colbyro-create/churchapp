// The Claude connector endpoint (docs/07 § 105): MCP over HTTP, one
// request at a time (no sessions). Claude sends the Supabase OAuth token
// of the person who connected; without a good one we answer 401 and point
// Claude at /.well-known/oauth-protected-resource to sign in.

import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
	assistantUserFromHeader,
	challengeHeader,
} from "@/modules/assistant/auth";
import { buildAssistantServer } from "@/modules/assistant/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

function unauthorized(origin: string) {
	return Response.json(
		{
			error: "invalid_token",
			error_description:
				"Connect Claude to the Heart City leader app (admins and staff only).",
		},
		{ status: 401, headers: { "WWW-Authenticate": challengeHeader(origin) } },
	);
}

export async function POST(req: Request) {
	const origin = new URL(req.url).origin;
	const user = await assistantUserFromHeader(req.headers.get("authorization"));
	if (!user) return unauthorized(origin);
	const server = buildAssistantServer(user);
	const transport = new WebStandardStreamableHTTPServerTransport({
		sessionIdGenerator: undefined,
		enableJsonResponse: true,
	});
	await server.connect(transport);
	try {
		return await transport.handleRequest(req);
	} finally {
		void server.close();
	}
}

// No server-to-Claude stream: everything is a plain request and answer.
function notAllowed() {
	return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
export const GET = notAllowed;
export const DELETE = notAllowed;
