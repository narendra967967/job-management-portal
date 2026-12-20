import type { Metadata, Viewport } from "next";
import { Geist_Mono } from "next/font/google";
import "./globals.css";
import { getAppName, getBranding, getTagline } from "@/lib/branding";
import { share } from "@/lib/share";
import { isIndexable, siteUrl } from "@/lib/site-url";
import { Suspense } from "react";
import { CouponLinkCatcher } from "@/components/coupons/code-box";
import { PopupGate } from "@/components/popups/popup-gate";
import { getCouponConfig } from "@/lib/coupons/config";
import { DEFAULT_COUPON_CONFIG } from "@/lib/coupons/model";
import { popupsRunning } from "@/lib/popups/serve";

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

// Title + favicon are admin-controlled (Settings → General → Branding), so the
// whole site reflects changes without a code deploy.
export async function generateMetadata(): Promise<Metadata> {
  const [appName, tagline, branding] = await Promise.all([getAppName(), getTagline(), getBranding()]);
  const fallbackTitle = tagline.show && tagline.text ? `${appName}: ${tagline.text}` : appName;
  const description =
    "Keep your whole job search in one place, make your resume fit every job, and follow up on time.";
  return {
    metadataBase: new URL(siteUrl()),
    // Pages set their own title; it becomes "Title · Jobtiva".
    title: { default: fallbackTitle, template: `%s · ${appName}` },
    description,
    applicationName: appName,
    // Belt and braces for non-production hosts (robots.txt already blocks them).
    ...(isIndexable() ? {} : { robots: { index: false, follow: false } }),
    ...share({ appName, path: "/", title: fallbackTitle, description }),
    icons: branding.hasFavicon
      ? { icon: [{ url: `/api/branding/favicon?v=${branding.faviconVersion}` }] }
      : undefined,
  };
}

/** ?code= links follow Settings → Coupons & discounts (on/off, days remembered). */
async function LinkCodeCatcher() {
  const c = await getCouponConfig().catch(() => DEFAULT_COUPON_CONFIG);
  return <CouponLinkCatcher enabled={c.linksEnabled} days={c.linkDays} />;
}

/** Popups (docs/popups/plan.md). With none live, the page loads and asks for nothing more. */
async function Popups() {
  return <PopupGate live={await popupsRunning()} />;
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#4F46E5",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistMono.variable} antialiased`}
        suppressHydrationWarning
      >
        {/* A ?code= link (coupons C17, referral links F26) is remembered from any page (C6, C9). */}
        <Suspense fallback={null}>
          <LinkCodeCatcher />
        </Suspense>
        {children}
        <Suspense fallback={null}>
          <Popups />
        </Suspense>
      </body>
    </html>
  );
}
