/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@krikbuzz/shared-types"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
