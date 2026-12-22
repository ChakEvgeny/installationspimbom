import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Ad images, readable from the ads tools.
  async headers() {
    return [{ source: "/ads/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] }];
  },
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
