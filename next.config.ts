import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: { bodySizeLimit: "105mb" },
    proxyClientMaxBodySize: "105mb",
  },
};

export default nextConfig;
