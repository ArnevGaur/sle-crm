import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The quotation PDF embeds these fonts (read from disk at runtime).
  outputFileTracingIncludes: {
    "/api/quotations/**": ["./src/assets/fonts/**", "./src/assets/brand/**"],
    "/q/**": ["./src/assets/fonts/**", "./src/assets/brand/**"],
  },
  // The old Vercel address forwards to the main one, so bookmarks and links already
  // sent (quotations, unsubscribe) keep working. Webhooks are left alone: Meta
  // posts leads to /api/hooks/* and doesn't follow redirects.
  async redirects() {
    return [
      {
        source: "/:path((?!api/hooks/).*)",
        has: [{ type: "host", value: "sle-crm-mz22.vercel.app" }],
        destination: "https://sle-crm.vercel.app/:path",
        permanent: false,
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
