import type { NextConfig } from "next";

// Sites allowed to show the public /embed forms in an iframe (space-separated origins)
const embedOrigins = process.env.EMBED_ALLOWED_ORIGINS ?? "https://earth-tours.co.il https://www.earth-tours.co.il";

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/embed/:path*", headers: [{ key: "Content-Security-Policy", value: `frame-ancestors 'self' ${embedOrigins}` }] }];
  },
  experimental: {
    serverActions: { bodySizeLimit: "12mb" },
  },
};

export default nextConfig;
