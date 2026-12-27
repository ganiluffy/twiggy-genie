import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite ships WASM files; load it with plain Node require instead of bundling.
  serverExternalPackages: ["@electric-sql/pglite"],
  // Read at run time by the MCP order card (lib/mcp-tools.ts), so they must be deployed with /mcp.
  outputFileTracingIncludes: { "/mcp": ["./lib/order-view.html", "./node_modules/leaflet/dist/leaflet.{css,js}"] },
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
