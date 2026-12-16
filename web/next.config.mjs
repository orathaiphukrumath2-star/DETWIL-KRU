import { fileURLToPath } from "node:url";

/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: {
    root: fileURLToPath(new URL(".", import.meta.url))
  },
  poweredByHeader: false,
  async headers() {
    // Google's sign-in button needs the page origin (never the path) in cross-origin requests.
    // Later entries override earlier ones for the same header.
    const googleSignIn = { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" };
    return [
      { source: "/:path*", headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" }
      ] },
      { source: "/studio", headers: [googleSignIn] },
      { source: "/register", headers: [googleSignIn] }
    ];
  }
};

export default nextConfig;
