// The MCP server Claude talks to (docs/07 § 105). One per request, for the
// person the token belongs to; no sessions are kept between requests.

import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ZodError } from "zod";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { RoomConflictError } from "@/modules/calendar/rooms/check";
import { whenText } from "./format";
import { ASSISTANT_TOOLS, type AssistantTool } from "./tools";

/** Calls per person per minute — plenty for a conversation, not for a loop. */
export const CALLS_PER_MINUTE = 60;

const INSTRUCTIONS = `You are helping a pastor or church staff member at Heart City Church (Angleton, TX) through their leader app. You act as them, with their permissions.
- Call who_am_i first to learn today's date and what this account may do.
- Dates and times are church time (US Central). Say them back in plain words.
- Before anything that changes something, say what you're about to do and get a yes. Before an email: call preview_email, show the subject, message and number of people, and only call send_email after a clear yes.
- If rooms clash, tell the person and only use book_anyway if they agree.
- Children (18 and under) and medical notes are never available here; don't try to find them.
- Prayer requests and notes are private: only share them with this person.`;

export function buildAssistantServer(user: AppUser): McpServer {
	const server = new McpServer(
		{ name: "heart-city-leaders", version: "1.0.0" },
		{ instructions: INSTRUCTIONS },
	);
	for (const t of ASSISTANT_TOOLS) {
		server.registerTool(
			t.name,
			{
				title: t.title,
				description: t.description,
				inputSchema: t.input,
				annotations: {
					title: t.title,
					readOnlyHint: !t.write,
					destructiveHint: Boolean(t.destructive),
					idempotentHint: !t.write,
					openWorldHint: false,
				},
			},
			async (args: unknown) => callTool(user, t, args),
		);
	}
	return server;
}

type ToolResult = {
	content: { type: "text"; text: string }[];
	isError?: boolean;
};

async function callTool(
	user: AppUser,
	t: AssistantTool,
	args: unknown,
	now = new Date(),
): Promise<ToolResult> {
	const recent = await db.auditLog.count({
		where: {
			actorUserId: user.id,
			action: "assistant.tool_used",
			createdAt: { gte: new Date(now.getTime() - 60_000) },
		},
	});
	if (recent >= CALLS_PER_MINUTE) {
		return errorResult("That's a lot at once — wait a minute and try again.");
	}
	let ok = true;
	try {
		const { timezone } = await getChurchPlace();
		const result = await t.run(
			{ user, now, tz: timezone },
			args as Parameters<typeof t.run>[1],
		);
		return { content: [{ type: "text", text: JSON.stringify(result) }] };
	} catch (e) {
		ok = false;
		return errorResult(await explain(e));
	} finally {
		await audit({
			actorUserId: user.id,
			action: "assistant.tool_used",
			entityType: "User",
			entityId: user.id,
			metadata: { tool: t.name, ok },
		}).catch(() => {});
	}
}

function errorResult(text: string): ToolResult {
	return { content: [{ type: "text", text }], isError: true };
}

/** Turn the app's usual errors into words Claude can pass on. */
export async function explain(e: unknown): Promise<string> {
	if (e instanceof RoomConflictError) {
		const { timezone } = await getChurchPlace();
		const list = e.conflicts
			.map(
				(c) =>
					`${c.resourceName}: "${c.eventName}" (${whenText(c.startsAt, null, false, timezone)})`,
			)
			.join("; ");
		return `${e.message} ${list}. Ask the person whether to book anyway (book_anyway: true) or pick another room or time.`;
	}
	if (e instanceof ZodError) {
		return `Some details aren't right: ${e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ")}`;
	}
	const { error } = toActionError(e);
	switch (error.code) {
		case "FORBIDDEN":
			return "This account isn't allowed to do that through Claude. It may be possible in the leader app.";
		case "NOT_FOUND":
			return "Not found. (It may have been removed, or it's a child's record, which Claude can't see.)";
		case "UNKNOWN":
			console.error("assistant tool failed", e);
			return "Something went wrong on the church app's side. Try again in a moment.";
		default:
			return error.message;
	}
}
