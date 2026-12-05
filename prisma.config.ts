import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  // The CLI (migrate deploy at build time) needs a session-mode connection; the app itself
  // uses DATABASE_URL, which in production points at Supabase's transaction pooler (port 6543).
  datasource: {
    url: process.env.DIRECT_URL || env("DATABASE_URL"),
  },
});
