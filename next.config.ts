import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    // geolocation=(self): our own pages may ask for location (FestDash
    // runner GPS and campsite pin). An empty allowlist disables it even for
    // the page itself, which is how the runner's live ping never worked.
    value: "camera=(), microphone=(), geolocation=(self)",
  },
];

// A build-stable version string (the git SHA on Vercel; a build timestamp
// otherwise). Evaluated once at build time and baked into the client bundle, so
// it changes per deploy but never per request. The service worker uses it to
// name its cache and to force a fresh install on every release.
const SW_VERSION =
  process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || `build-${Date.now()}`;

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Server-made PDFs (utils/numerology/pdf.ts): headless Chromium for Vercel.
  // Loaded with plain require so its compressed browser files ship as-is.
  serverExternalPackages: ["@sparticuz/chromium", "playwright-core"],
  // File tracing follows imports, and both packages read files they never
  // import: playwright-core its browsers.json, @sparticuz/chromium the
  // compressed browser in bin/. Without these the PDF route failed on Vercel
  // with "Cannot find module …/playwright-core/browsers.json" (2026-12-27).
  outputFileTracingIncludes: {
    "/api/apps-tools/astrology-hebrew/pdf/file": [
      "./node_modules/playwright-core/**/*",
      "./node_modules/@sparticuz/chromium/**/*",
    ],
  },
  env: {
    NEXT_PUBLIC_SW_VERSION: SW_VERSION,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      {
        // Never let the browser serve the service worker script from its HTTP
        // cache — otherwise a deploy can be pinned to the old worker.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
  async redirects() {
    // The promoter program is NorthEDM-wide, not FestDash-specific — it moved to
    // /promote. Keep the old FestDash URLs working (QR codes, links people already
    // shared, bookmarks) so nothing that's out in the world breaks.
    return [
      { source: "/festdash/promoter-signup", destination: "/promote", permanent: true },
      { source: "/festdash/referrals", destination: "/promote/codes", permanent: true },
      { source: "/festdash/promoter-dashboard", destination: "/promote/dashboard", permanent: true },
      // /crowdwave/forum was a stale duplicate of /forum: same `threads` table,
      // but an older copy of the composer with no content moderation, no
      // categories and no hearts. Anyone entering the forum through CrowdWave
      // posted unmoderated. Removed; these keep existing links working.
      // Gee's store moved from /gee to /Gees (owner's choice of link, 2026-11-03).
      { source: "/gee", destination: "/Gees", permanent: true },
      { source: "/gee/manage", destination: "/Gees/manage", permanent: true },
      { source: "/crowdwave/forum", destination: "/forum", permanent: true },
      { source: "/crowdwave/forum/:id", destination: "/forum/:id", permanent: true },
    ];
  },
};

export default nextConfig;
