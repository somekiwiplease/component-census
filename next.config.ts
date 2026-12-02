import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Keep Playwright and SQLite server-side only — never bundle into client
  serverExternalPackages: ["playwright", "better-sqlite3"],
};

export default nextConfig;
