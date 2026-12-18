import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Changes on every build so browsers fetch the fresh dataset after each (nightly) deploy.
  env: { NEXT_PUBLIC_DATA_VERSION: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 8) ?? String(Date.now()) },
  cacheComponents: true,
  experimental: {
    globalNotFound: true,
  },
  // Detail pages read the generated dataset from disk; make sure it ships with the server output.
  outputFileTracingIncludes: {
    "/*": ["./public/data/exhibitors.json"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/data/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=300, stale-while-revalidate=86400" }],
      },
    ];
  },
};

export default nextConfig;
