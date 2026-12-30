import type { NextConfig } from "next";
const dev = process.env.NODE_ENV === "development";
const config: NextConfig = {
  devIndicators: false,
  images: { unoptimized: true },
  trailingSlash: true,
  experimental: { agentFeedback: true },
  ...(dev ? { async rewrites() { return [
    { source: "/api/:path*", destination: "http://127.0.0.1:8000/api/:path*" },
    { source: "/upload/:path*", destination: "http://127.0.0.1:8000/upload/:path*" },
    { source: "/health", destination: "http://127.0.0.1:8000/health" },
  ]; } } : { output: "export" }),
};
export default config;
