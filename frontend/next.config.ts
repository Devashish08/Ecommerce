import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const hostedFrontendBuild =
  process.env.VERCEL_ENV === "production" ||
  process.env.VERCEL_ENV === "preview" ||
  process.env.REQUIRE_FRONTEND_HOSTED_ENV === "true";

function requireHostedEnv(name: string): string {
  const value = (process.env[name] || "").trim();
  if (!value) {
    throw new Error(`${name} is required for hosted frontend builds`);
  }
  if (/[<>]|your_|example|placeholder/.test(value)) {
    throw new Error(`${name} still contains a placeholder value`);
  }
  return value;
}

if (hostedFrontendBuild) {
  const apiUrl = requireHostedEnv("NEXT_PUBLIC_API_URL");
  const parsedApiUrl = new URL(apiUrl);
  if (parsedApiUrl.protocol !== "https:") {
    throw new Error("NEXT_PUBLIC_API_URL must use https:// for hosted frontend builds");
  }
  if (parsedApiUrl.pathname.replace(/\/$/, "") !== "/api") {
    throw new Error("NEXT_PUBLIC_API_URL must point to the backend /api base for hosted frontend builds");
  }
  if (
    parsedApiUrl.hostname === "localhost" ||
    parsedApiUrl.hostname.startsWith("127.") ||
    parsedApiUrl.hostname === "0.0.0.0" ||
    parsedApiUrl.hostname.startsWith("10.") ||
    parsedApiUrl.hostname.startsWith("192.168.") ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(parsedApiUrl.hostname)
  ) {
    throw new Error("NEXT_PUBLIC_API_URL must not point to a local or private host for hosted frontend builds");
  }

  [
    "NEXT_PUBLIC_FIREBASE_API_KEY",
    "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
    "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
    "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
    "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
    "NEXT_PUBLIC_FIREBASE_APP_ID",
  ].forEach(requireHostedEnv);
}

const nextConfig: NextConfig = {
  // The container image runs `.next/standalone/server.js` without node_modules.
  output: "standalone",
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
      {
        protocol: "https",
        hostname: "placehold.co",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
