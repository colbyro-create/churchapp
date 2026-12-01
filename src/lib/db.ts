// Prisma client singleton.
//
// In development, Next.js HMR re-imports modules on every change. Without a
// global cache, each re-import spawns a new PrismaClient → too many connections.
// The globalThis stash keeps a single instance across HMR boundaries.
//
// In production, modules are imported once per process, so the stash is a
// harmless no-op — we skip caching there to avoid accidental cross-request
// state in serverless runtimes.

import "server-only";
import { PrismaClient } from "@prisma/client";
import { resolveDatabaseUrl } from "./database-url.mjs";

const globalForPrisma = globalThis as unknown as {
	prisma?: PrismaClient;
};

// On Supabase the runtime URL is derived from DIRECT_URL (see
// database-url.mjs); locally it is DATABASE_URL as before.
const datasourceUrl = resolveDatabaseUrl(process.env);

export const db =
	globalForPrisma.prisma ??
	new PrismaClient(datasourceUrl ? { datasourceUrl } : undefined);

if (process.env.NODE_ENV !== "production") {
	globalForPrisma.prisma = db;
}
