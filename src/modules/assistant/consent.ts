// The "Allow Claude?" step of Supabase Auth's OAuth 2.1 server (docs/07
// § 105). Supabase sends the browser to /oauth/consent?authorization_id=…;
// we read the request and send the person's answer, using their own
// session (Supabase checks it is the same person who started).

import "server-only";
import { z } from "zod";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const authorizationIdSchema = z
	.string()
	.trim()
	.regex(/^[A-Za-z0-9_-]{8,128}$/, "That link isn't right.");

export type ConsentRequest =
	| {
			kind: "ask";
			clientName: string;
			clientUri: string | null;
			redirectUri: string;
			authUserId: string;
			scope: string;
	  }
	| { kind: "redirect"; url: string };

type Fetch = typeof fetch;

async function call(
	method: "GET" | "POST",
	path: string,
	body?: unknown,
	fetchImpl: Fetch = fetch,
): Promise<unknown> {
	const config = getSupabaseConfig();
	if (!config) throw new Error("Supabase Auth is not configured.");
	const supabase = await createSupabaseServerClient();
	const {
		data: { session },
	} = await supabase.auth.getSession();
	if (!session) throw new Error("Not signed in.");
	const res = await fetchImpl(`${config.url}/auth/v1${path}`, {
		method,
		headers: {
			apikey: config.anonKey,
			Authorization: `Bearer ${session.access_token}`,
			...(body ? { "Content-Type": "application/json" } : {}),
		},
		body: body ? JSON.stringify(body) : undefined,
		cache: "no-store",
	});
	if (!res.ok) throw new Error(`Supabase answered ${res.status}.`);
	return res.json();
}

/** Turns Supabase's answer into what the page shows. Pure. */
export function readConsentRequest(data: unknown): ConsentRequest | null {
	if (!data || typeof data !== "object") return null;
	const d = data as Record<string, unknown>;
	if (typeof d.redirect_url === "string" && !("client" in d)) {
		return { kind: "redirect", url: d.redirect_url };
	}
	const client = (d.client ?? {}) as Record<string, unknown>;
	const user = (d.user ?? {}) as Record<string, unknown>;
	if (typeof d.redirect_uri !== "string" || typeof user.id !== "string") {
		return null;
	}
	const name =
		typeof client.client_name === "string" && client.client_name.trim()
			? client.client_name.trim().slice(0, 80)
			: "An app";
	return {
		kind: "ask",
		clientName: name,
		clientUri: typeof client.client_uri === "string" ? client.client_uri : null,
		redirectUri: d.redirect_uri,
		authUserId: user.id,
		scope: typeof d.scope === "string" ? d.scope : "",
	};
}

export async function getConsentRequest(
	authorizationId: string,
): Promise<ConsentRequest | null> {
	const id = authorizationIdSchema.parse(authorizationId);
	try {
		return readConsentRequest(await call("GET", `/oauth/authorizations/${id}`));
	} catch {
		return null;
	}
}

/** Sends Allow / Don't allow; returns where to send the browser next. */
export async function answerConsent(
	authorizationId: string,
	approve: boolean,
): Promise<string | null> {
	const id = authorizationIdSchema.parse(authorizationId);
	const data = (await call("POST", `/oauth/authorizations/${id}/consent`, {
		action: approve ? "approve" : "deny",
	})) as { redirect_url?: unknown };
	return typeof data.redirect_url === "string" ? data.redirect_url : null;
}
