
import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  // Bound page generation memory on small build hosts and high-core laptops.
  experimental: { cpus: 2 },
  serverExternalPackages: [
    "better-auth",
    "@better-auth/mongo-adapter",
    "mongodb",
    "nodemailer",
  ],

  ...(process.env.STUDIO_STANDALONE_BUILD === "1"
    ? { output: "standalone" as const }
    : {}),

  poweredByHeader: false,

  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },

  async headers() {
    const privateHeaders = [
      {
        key: "Cache-Control",
        value: "private, no-store, max-age=0",
      },
      {
        key: "Referrer-Policy",
        value: "no-referrer",
      },
      {
        key: "X-Robots-Tag",
        value: "noindex, nofollow, noarchive",
      },
    ];

    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "base-uri 'self'; object-src 'none'; frame-ancestors 'none'",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
        ],
      },
      ...[
        "/portal/:path*",
        "/api/portal/:path*",
        "/admin/:path*",
        "/api/admin/:path*",
        "/api/auth/:path*",
        "/api/cron/:path*",
        "/api/uploads/:path*",
        "/api/bookings/:path*",
        "/api/payments/:path*",
        "/api/webhooks/:path*",
        "/api/inquiries",
      ].map((source) => ({
        source,
        headers: privateHeaders,
      })),
    ];
  },
};

export default config;
