import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite ships WASM files; load it with plain Node require instead of bundling.
  serverExternalPackages: ["@electric-sql/pglite"],
  cacheComponents: true,
  partialPrefetching: true,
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
