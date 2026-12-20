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
