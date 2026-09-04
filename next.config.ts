import type { NextConfig } from "next";

const MOODLE = process.env.NEXT_PUBLIC_MOODLE_URL ?? "https://learn.ulum.rs";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            // Aplikacija se prikazuje UNUTAR Moodle iframe-a, pa se sme uokviriti
            // samo sa Moodle-a. Namerno NEMA `X-Frame-Options` — DENY/SAMEORIGIN
            // bi oborio LTI launch, a `frame-ancestors` ga ionako pregazi.
            key: "Content-Security-Policy",
            value: `frame-ancestors 'self' ${MOODLE};`,
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
