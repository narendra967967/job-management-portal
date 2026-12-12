import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// Video hosts a How-to guide may embed — keep in step with IFRAME_HOSTS in
// lib/guide-html.ts (the sanitizer only lets these iframes through).
const GUIDE_FRAME_HOSTS = [
  "https://www.youtube.com",
  "https://youtube.com",
  "https://www.youtube-nocookie.com",
  "https://player.vimeo.com",
  "https://www.loom.com",
];

// Content-Security-Policy. script-src still needs 'unsafe-inline' for Next.js's
// inline bootstrap scripts (a nonce-based CSP via middleware would remove it, at
// the cost of rendering every page dynamically). Everything else is locked to
// our own origin, except Google reCAPTCHA (script + its iframe) on the sign-in
// pages and Razorpay Checkout (its script, its payment window iframe and its
// API calls) for plan payments: no other third-party scripts, no framing of
// our pages, no plugins.
const RECAPTCHA_HOSTS = "https://www.google.com https://www.gstatic.com https://recaptcha.google.com";
const RAZORPAY_SCRIPT = "https://checkout.razorpay.com";
const RAZORPAY_FRAMES = "https://api.razorpay.com https://checkout.razorpay.com";
const RAZORPAY_CONNECT = "https://api.razorpay.com https://lumberjack.razorpay.com";
const CSP = [
  "default-src 'self'",
  // 'wasm-unsafe-eval' lets the interviewer's voice run (public/voice-worker.mjs):
  // WebAssembly only, not eval, and the files are our own.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' ${RECAPTCHA_HOSTS} ${RAZORPAY_SCRIPT}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:", // guide images may be any https URL
  "media-src 'self' https:", // guide <video>
  "font-src 'self' data:",
  `connect-src 'self' ${RECAPTCHA_HOSTS} ${RAZORPAY_CONNECT}`, // fetch + support-chat EventSource; AI/Gmail calls are server-side
  `frame-src 'self' ${GUIDE_FRAME_HOSTS.join(" ")} ${RECAPTCHA_HOSTS} ${RAZORPAY_FRAMES}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// microphone: interview answers can be spoken (components/mock-interviews/dictation.tsx).
// Blocked, Chrome refuses speech to text without even asking. It's allowed on
// every page because links inside the app keep the policy of the first page that
// loaded. Only our own pages, and the browser still asks each person.
// payment: Razorpay's window may use the Payment Request API (cards/UPI).
const permissions = (camera: "" | "self") =>
  `camera=(${camera}), microphone=(self), geolocation=(), payment=(self "https://api.razorpay.com" "https://checkout.razorpay.com"), usb=(), browsing-topics=()`;

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  {
    key: "Permissions-Policy",
    value: permissions(""),
  },
  // Production builds only: dev needs eval/websockets for hot reload, and HSTS
  // is meaningless on http://localhost. Preprod and prod are HTTPS-only.
  ...(isProd
    ? [
        { key: "Content-Security-Policy", value: CSP },
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
      ]
    : []),
];

const nextConfig: NextConfig = {
  // Don't advertise the framework (X-Powered-By: Next.js).
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // The hidden page the interviewer's voice runs in (public/voice-frame.html):
      // only our own pages may embed it, and it's cut off from other sites so the
      // voice can use several cores. The files it loads need the same label.
      {
        source: "/voice-frame.html",
        headers: [
          { key: "Document-Isolation-Policy", value: "isolate-and-require-corp" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          ...(isProd ? [{ key: "Content-Security-Policy", value: CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'") }] : []),
        ],
      },
      // The interviewer's voice files: the version is in the path, so keep them for good.
      { source: "/voice/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      // Pages with plan checkout: Razorpay opens bank / 3-D Secure pages in a
      // popup that reports back to its window, which "same-origin" would cut
      // off. Listed after the default so it wins for these paths.
      ...["/upgrade", "/settings"].map((source) => ({
        source,
        headers: [{ key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" }],
      })),
      // A partner's profile photo can be taken with the camera
      // (components/referrals/camera-dialog.tsx). The whole section, not one
      // page: the policy is the one the first page loaded with, and links
      // inside the section don't reload it. The browser still asks each person.
      ...["/jmp-admin/:path*", "/influencer/:path*"].map((source) => ({
        source,
        headers: [{ key: "Permissions-Policy", value: permissions("self") }],
      })),
    ];
  },
  // Emit a self-contained server (.next/standalone/server.js) so the Docker
  // runtime image only needs Node + the traced deps — no full node_modules.
  output: "standalone",
  // Keep Node-only libraries out of the bundle: the résumé text extractors and
  // the email libraries. mailauth bundled spends ~1 minute on a DKIM check that
  // takes 0.4 s unbundled; mailparser goes with it.
  // phonemizer carries its own WebAssembly (lib/mock-interviews/speech.ts).
  serverExternalPackages: ["phonemizer", "mammoth", "nodemailer", "mailauth", "mailparser"],
  // Invoice PDFs (lib/invoices/pdf.tsx) load fonts the standalone trace can't
  // see, so they're listed here for the server image: the rupee font (read from
  // disk by path), and pdfkit's built-in Helvetica and friends, which pdfkit
  // loads through its package "imports" alias (#standard-fonts/*). Without the
  // second, invoices fail on preprod/prod with "Cannot find module
  // …/pdfkit/js/standard-fonts/Helvetica.cjs" while working locally. The font
  // files each load a shared helper from standard-fonts/chunks/, hence **.
  outputFileTracingIncludes: {
    "/**": [
      "./node_modules/@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-latin-ext-*-normal.woff",
      "./node_modules/pdfkit/js/standard-fonts/**/*.cjs",
      // The interviewer's word list, read from disk (lib/mock-interviews/speech.ts).
      "./lib/mock-interviews/data/words-en.tsv.gz",
    ],
  },
  experimental: {
    // Next 15.5's dev-only segment explorer wraps every layout and page in extra
    // components in the browser, which shifts React's useId values there: every
    // menu, popover and input id then differs from the server's HTML, and dev
    // logs a hydration warning on each page. Production never has it. Off here
    // until Next fixes it (re-check on the next Next.js upgrade).
    devtoolSegmentExplorer: false,
    serverActions: {
      // Résumé uploads go through a Server Action (default cap: 1 MB). The app
      // allows files up to 5 MB (RESUME_MAX_BYTES); leave room for the
      // multipart overhead. Keep in step with Nginx's client_max_body_size (8m).
      bodySizeLimit: "6mb",
    },
  },
};

export default nextConfig;
