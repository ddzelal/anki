import type { NextConfig } from "next";

/**
 * `frame-ancestors` prima ISHODIŠTE (shemu + host), ne putanju — ako env sadrži npr.
 * "https://learn.ulum.rs/my/", ceo izraz postaje nevažeći i Moodle iframe pukne.
 * Zato se ishodište uvek izvuče iz vrednosti, kakva god bila.
 */
function moodleOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_MOODLE_URL ?? "https://learn.ulum.rs";
  try {
    return new URL(raw).origin;
  } catch {
    return "https://learn.ulum.rs";
  }
}

const MOODLE = moodleOrigin();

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
