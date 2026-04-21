// Clerk → app webhook. Keeps the local `users` table in sync with Clerk's
// identity events.
//
// Svix-signed (Clerk uses Svix under the hood). The signing secret lives in
// `CLERK_WEBHOOK_SECRET` — you set this AFTER the endpoint exists and the
// Clerk dashboard has issued a secret for your endpoint URL.
//
// Idempotent: every handler is an upsert or an updateMany, so re-delivery
// from Clerk is safe.

import { headers } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { Webhook } from "svix";
import { db } from "@/lib/db";

// The svix SDK uses Node APIs (crypto, Buffer) — don't run this at the Edge.
export const runtime = "nodejs";

type ClerkEmailAddress = {
	id: string;
	email_address: string;
};

type ClerkUser = {
	id: string;
	first_name: string | null;
	last_name: string | null;
	primary_email_address_id: string | null;
	email_addresses: ClerkEmailAddress[];
};

type ClerkEvent =
	| { type: "user.created"; data: ClerkUser }
	| { type: "user.updated"; data: ClerkUser }
	| { type: "user.deleted"; data: { id: string } }
	| { type: string; data: unknown };

function primaryEmailOf(user: ClerkUser): string {
	if (user.primary_email_address_id) {
		const primary = user.email_addresses.find(
			(e) => e.id === user.primary_email_address_id,
		);
		if (primary) return primary.email_address;
	}
	return user.email_addresses[0]?.email_address ?? "";
}

export async function POST(req: NextRequest): Promise<NextResponse> {
	const secret = process.env.CLERK_WEBHOOK_SECRET;
	if (!secret) {
		console.error(
			"[clerk webhook] CLERK_WEBHOOK_SECRET not set — refusing to accept payloads.",
		);
		return NextResponse.json(
			{ error: "Webhook secret not configured" },
			{ status: 500 },
		);
	}

	const hdrs = await headers();
	const svixId = hdrs.get("svix-id");
	const svixTimestamp = hdrs.get("svix-timestamp");
	const svixSignature = hdrs.get("svix-signature");

	if (!svixId || !svixTimestamp || !svixSignature) {
		return NextResponse.json(
			{ error: "Missing svix headers" },
			{ status: 400 },
		);
	}

	const body = await req.text();

	let event: ClerkEvent;
	try {
		const wh = new Webhook(secret);
		event = wh.verify(body, {
			"svix-id": svixId,
			"svix-timestamp": svixTimestamp,
			"svix-signature": svixSignature,
		}) as ClerkEvent;
	} catch (err) {
		console.error("[clerk webhook] signature verification failed", err);
		return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
	}

	switch (event.type) {
		case "user.created":
		case "user.updated": {
			const data = event.data as ClerkUser;
			const email = primaryEmailOf(data);
			await db.user.upsert({
				where: { clerkId: data.id },
				update: {
					email,
					firstName: data.first_name ?? "",
					lastName: data.last_name ?? "",
					// Intentionally NOT updating `role` — Clerk is not the source
					// of truth for role. Role promotions happen in /admin/users.
				},
				create: {
					clerkId: data.id,
					email,
					firstName: data.first_name ?? "",
					lastName: data.last_name ?? "",
					role: "member",
				},
			});
			break;
		}
		case "user.deleted": {
			const id = (event.data as { id: string }).id;
			// updateMany because the user may not exist locally (e.g., Clerk
			// user was never synced). No-op is fine.
			await db.user.updateMany({
				where: { clerkId: id, deletedAt: null },
				data: { deletedAt: new Date() },
			});
			break;
		}
		default:
			// Acknowledge unknown event types so Clerk doesn't retry forever.
			break;
	}

	return NextResponse.json({ received: true }, { status: 200 });
}
