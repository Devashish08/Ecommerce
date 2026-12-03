import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const hostedFrontendBuild =
  process.env.VERCEL_ENV === "production" ||
  process.env.VERCEL_ENV === "preview" ||
  process.env.REQUIRE_FRONTEND_HOSTED_ENV === "true";

// When the API runs beside the site in one container, the site passes /api to
// it, and the browser needs one address only. Empty: the API has its own
// address and no request is passed on.
const apiProxyTarget = (process.env.API_PROXY_TARGET || "").trim().replace(/\/+$/, "");
if (apiProxyTarget && !/^https?:\/\/[^/]+$/.test(apiProxyTarget)) {
  throw new Error("API_PROXY_TARGET must be an origin such as http://127.0.0.1:8081, without a path");
}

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
  // Development sign-in accepts a token that anybody can write.
  if ((process.env.NEXT_PUBLIC_DEV_AUTH || "").trim() !== "") {
    throw new Error("NEXT_PUBLIC_DEV_AUTH must not be set for hosted frontend builds");
  }
  const apiUrl = requireHostedEnv("NEXT_PUBLIC_API_URL");
  if (apiProxyTarget) {
    // The browser must call the site's own address, whatever that address is.
    if (apiUrl !== "/api") {
      throw new Error("NEXT_PUBLIC_API_URL must be /api when API_PROXY_TARGET is set");
    }
  } else {
    // Checked before parsing: a path such as /api is not a URL on its own.
    if (!apiUrl.startsWith("https://")) {
      throw new Error("NEXT_PUBLIC_API_URL must use https:// for hosted frontend builds");
    }
    const parsedApiUrl = new URL(apiUrl);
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
  async rewrites() {
    if (!apiProxyTarget) return [];
    return [{ source: "/api/:path*", destination: `${apiProxyTarget}/api/:path*` }];
  },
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
