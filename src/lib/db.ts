import "server-only";
import { Pool } from "pg";
import { attachDatabasePool } from "@vercel/functions";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const pool = new Pool({
    connectionString,
    // Serverless: each instance keeps only a few connections and drops idle ones quickly,
    // so many short-lived instances can't exhaust the database's connection limit.
    max: 3,
    idleTimeoutMillis: 5_000,
    // Fail fast instead of hanging if a connection is dead or the database is unreachable.
    connectionTimeoutMillis: 10_000,
    query_timeout: 30_000,
    keepAlive: true,
  });
  // A connection dropped by the server while idle must not crash the process.
  pool.on("error", (err) => console.error("[db] idle connection error:", err.message));
  // On Vercel, keeps the instance alive long enough to close idle connections before it is
  // suspended, so a resumed instance never reuses a connection the pooler already closed.
  attachDatabasePool(pool);
  return new PrismaClient({
    adapter: new PrismaPg(pool),
    // With a small pool, a transaction may briefly wait for a free connection.
    transactionOptions: { maxWait: 10_000, timeout: 20_000 },
  });
}

// Reuse one client across hot reloads in dev.
const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createClient> };
export const db = globalForPrisma.prisma ?? createClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;

export type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
