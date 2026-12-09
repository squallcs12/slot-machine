import type { NextConfig } from "next";

// The browser only ever talks to this Next.js server; /api/* is proxied to
// Django, so there is no CORS to configure. Django routes end with "/".
const backendUrl = process.env.BACKEND_URL ?? "http://localhost:8000";

const nextConfig: NextConfig = {
  rewrites() {
    return [{ source: "/api/:path*", destination: `${backendUrl}/api/:path*/` }];
  },
};

export default nextConfig;
