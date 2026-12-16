import type { NextConfig } from "next";

// Sites allowed to show the public /embed forms in an iframe (space-separated origins)
const embedOrigins = process.env.EMBED_ALLOWED_ORIGINS ?? "https://earth-tours.co.il https://www.earth-tours.co.il";

const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: "/embed/:path*", headers: [{ key: "Content-Security-Policy", value: `frame-ancestors 'self' ${embedOrigins}` }] },
      // The connector's approval screen must not be framed by another site
      { source: "/oauth/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'none'" }] },
    ];
  },
  // The website keeps WordPress-style URLs that end with "/"; src/middleware.ts normalizes slashes per host
  skipTrailingSlashRedirect: true,
  images: { remotePatterns: [{ protocol: "https", hostname: "earth-tours.co.il" }] },
  experimental: {
    serverActions: { bodySizeLimit: "12mb" },
  },
};

export default nextConfig;
