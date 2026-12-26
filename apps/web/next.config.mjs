import { fileURLToPath } from "node:url";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@krikbuzz/shared-types"],
  webpack(config) {
    config.resolve.alias = {
      ...config.resolve.alias,
      "@krikbuzz/shared-types": fileURLToPath(
        new URL("../../packages/shared-types/src/index.ts", import.meta.url),
      ),
    };
    return config;
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
