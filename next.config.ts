import type { NextConfig } from "next";

// The sandbox preview proxies port 3000 through a public host, so the browser
// sends an Origin that Next's dev-server asset/HMR guard would otherwise block.
// This only ever runs in the Base44 preview (BASE44_PREVIEW_MODE=1); everywhere
// else the list stays empty and Next's default behaviour is unchanged.
const previewOrigins: string[] = [];
if (
  process.env.BASE44_PREVIEW_MODE === "1" &&
  process.env.BASE44_PUBLIC_HOST_SUFFIX
) {
  previewOrigins.push(`3000-${process.env.BASE44_PUBLIC_HOST_SUFFIX}`);
}

const nextConfig: NextConfig = {
  allowedDevOrigins: previewOrigins,
  eslint: { ignoreDuringBuilds: true },
  experimental: {
    serverActions: { bodySizeLimit: "12mb" },
  },
};

export default nextConfig;
