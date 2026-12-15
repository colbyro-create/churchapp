import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/get-current-user", () => ({
	appUserById: vi.fn(),
	appUserByAuthId: vi.fn(),
}));

import {
	bearerToken,
	challengeHeader,
	protectedResourceMetadata,
	verifyAccessToken,
} from "../auth";
import { readConsentRequest } from "../consent";

afterEach(() => vi.unstubAllEnvs());

describe("bearerToken", () => {
	it("reads only a well-formed bearer token", () => {
		expect(bearerToken("Bearer abc.def.ghi-123")).toBe("abc.def.ghi-123");
		expect(bearerToken("bearer abcdefghijk")).toBeNull();
		expect(bearerToken("Basic abcdefghijk")).toBeNull();
		expect(bearerToken("Bearer short")).toBeNull();
		expect(bearerToken(null)).toBeNull();
	});
});

describe("verifyAccessToken", () => {
	it("asks Supabase and returns the user id only for a good token", async () => {
		vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ref.supabase.co");
		vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
		const seen: string[] = [];
		const good = vi.fn(async (url: string, init: RequestInit) => {
			seen.push(
				url,
				String((init.headers as Record<string, string>).Authorization),
			);
			return Response.json({ id: "auth-1" });
		});
		expect(
			await verifyAccessToken("tok-123456789", {
				fetchImpl: good as unknown as typeof fetch,
			}),
		).toBe("auth-1");
		expect(seen).toEqual([
			"https://ref.supabase.co/auth/v1/user",
			"Bearer tok-123456789",
		]);
		const bad = vi.fn(async () => new Response("{}", { status: 401 }));
		expect(
			await verifyAccessToken("tok-123456789", {
				fetchImpl: bad as unknown as typeof fetch,
			}),
		).toBeNull();
	});
	it("is off without Supabase", async () => {
		vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
		expect(await verifyAccessToken("tok-123456789")).toBeNull();
	});
});

describe("sign-in metadata", () => {
	it("points Claude at Supabase Auth", () => {
		vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ref.supabase.co");
		vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
		expect(protectedResourceMetadata("https://leaders.x")).toMatchObject({
			resource: "https://leaders.x/api/mcp",
			authorization_servers: ["https://ref.supabase.co/auth/v1"],
		});
		expect(challengeHeader("https://leaders.x")).toBe(
			'Bearer resource_metadata="https://leaders.x/.well-known/oauth-protected-resource"',
		);
	});
});

describe("readConsentRequest", () => {
	it("reads a request to ask about", () => {
		expect(
			readConsentRequest({
				authorization_id: "a",
				redirect_uri: "https://claude.ai/api/mcp/auth_callback",
				client: { client_name: "Claude", client_uri: "https://claude.ai" },
				user: { id: "auth-1", email: "x@y" },
				scope: "email",
			}),
		).toEqual({
			kind: "ask",
			clientName: "Claude",
			clientUri: "https://claude.ai",
			redirectUri: "https://claude.ai/api/mcp/auth_callback",
			authUserId: "auth-1",
			scope: "email",
		});
	});
	it("passes an already-answered request straight back", () => {
		expect(
			readConsentRequest({ redirect_url: "https://claude.ai/cb?code=1" }),
		).toEqual({
			kind: "redirect",
			url: "https://claude.ai/cb?code=1",
		});
	});
	it("rejects junk", () => {
		expect(readConsentRequest(null)).toBeNull();
		expect(readConsentRequest({ client: {} })).toBeNull();
	});
});
