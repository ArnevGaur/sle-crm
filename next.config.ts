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
  // The old Vercel address forwards everything to the main one, so bookmarks and
  // links already sent (quotations, unsubscribe) keep working. Webhooks (Meta,
  // website forms) are configured with sle-crm.vercel.app.
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "sle-crm-mz22.vercel.app" }],
        destination: "https://sle-crm.vercel.app/:path*",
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
