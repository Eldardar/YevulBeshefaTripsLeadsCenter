import type { NextConfig } from "next";

// Sites allowed to show the public /embed forms in an iframe (space-separated origins)
const embedOrigins = process.env.EMBED_ALLOWED_ORIGINS ?? "https://earth-tours.co.il https://www.earth-tours.co.il";

const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: "/embed/:path*", headers: [{ key: "Content-Security-Policy", value: `frame-ancestors 'self' ${embedOrigins}` }] },
      // The connector's approval screen must not be framed by another site
      { source: "/oauth/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'none'" }] },
      // Personal upload links: not framed, not cached, and the address (it holds the token) isn't passed to other sites
      {
        source: "/upload/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ];
  },
  // src/middleware.ts normalizes trailing slashes on pages and leaves /api/* alone (webhooks)
  skipTrailingSlashRedirect: true,
  images: { remotePatterns: [{ protocol: "https", hostname: "earth-tours.co.il" }] },
  experimental: {
    // Documents are up to 10MB, plus the form around them. Middleware has its own limit and cuts longer bodies
    serverActions: { bodySizeLimit: "12mb" },
    middlewareClientMaxBodySize: "12mb",
  },
};

export default nextConfig;
