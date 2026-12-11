import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The editor runs locally in dev mode for the whole team; hide the
  // Next.js dev badge so it doesn't overlap the preview panel.
  devIndicators: false,
};

export default nextConfig;
