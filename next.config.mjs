/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Serialize Windows prerender writes and retry transient EPERM directory races.
  ...(process.platform === "win32" ? {
    experimental: {
      cpus: 1,
      staticGenerationRetryCount: 3,
      workerThreads: false,
    },
  } : {}),
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
};

export default nextConfig;

