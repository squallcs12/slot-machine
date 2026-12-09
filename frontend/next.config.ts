import type { NextConfig } from "next";

// The browser only ever talks to this Next.js server; /api/* is proxied to
// Django, so there is no CORS to configure. Django routes end with "/". The destination is
// fixed when the app is built, so BACKEND_URL is a build argument in the production image.
const backendUrl = process.env.BACKEND_URL ?? "http://localhost:8000";

const nextConfig: NextConfig = {
  // A self-contained server for the production image (see frontend/Dockerfile).
  output: "standalone",
  rewrites() {
    return [{ source: "/api/:path*", destination: `${backendUrl}/api/:path*/` }];
  },
};

export default nextConfig;
