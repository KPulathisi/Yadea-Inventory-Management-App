import type { NextConfig } from "next";

const securityHeaders = [
  // Keep every page out of search engines and link previews
  { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
  // Never allow the app inside someone else's iframe
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // Camera only for this site itself (taking product photos), never for embedded content
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // Product photos are compressed in the browser (~150-300 KB) before upload;
    // this leaves headroom for the occasional larger PNG.
    serverActions: { bodySizeLimit: "3mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Logged-in pages contain business data: never cache them in shared caches.
      // Product photos set their own private, long-lived cache header in their route.
      {
        source: "/((?!_next/static|_next/image|product-image/).*)",
        headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }],
      },
    ];
  },
};

export default nextConfig;
