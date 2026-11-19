import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingIncludes: {
    "/**": ["./prisma/demo-snapshot.json.gz"],
  },
  experimental: {
    staleTimes: {
      dynamic: 180,
      static: 300,
    },
    optimizePackageImports: ["lucide-react"],
  },
  webpack: (config, { dev, isServer }) => {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
        zlib: false,
      };
    }
    if (dev) {
      const prevIgnored = Array.isArray(config.watchOptions?.ignored)
        ? config.watchOptions.ignored.filter(
            (item: unknown): item is string =>
              typeof item === "string" && item.length > 0
          )
        : [];
      config.watchOptions = {
        ...config.watchOptions,
        ignored: [
          ...prevIgnored,
          "**/prisma/*.db",
          "**/prisma/*.db-*",
          "**/*.db",
          "**/*.db-journal",
          "**/*.db-wal",
          "**/*.db-shm",
        ],
      };
    }
    return config;
  },
};

export default nextConfig;
