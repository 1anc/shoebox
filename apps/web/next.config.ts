import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The design system is TypeScript source, so Next.js compiles it with the app.
  transpilePackages: ["@shoebox/ui", "@shoebox/core", "@shoebox/db"],
};

export default nextConfig;
