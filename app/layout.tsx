import type { Metadata, Viewport } from "next";
import { Geist_Mono } from "next/font/google";
import "./globals.css";
import { getAppName, getBranding, getTagline } from "@/lib/branding";
import { isIndexable, siteUrl } from "@/lib/site-url";
import { Suspense } from "react";
import { CouponLinkCatcher } from "@/components/coupons/code-box";
import { getCouponConfig } from "@/lib/coupons/config";
import { DEFAULT_COUPON_CONFIG } from "@/lib/coupons/model";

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
    "Job application tracker with AI. Turn job alerts into leads, score roles against your résumé and follow up on every application.";
  return {
    metadataBase: new URL(siteUrl()),
    // Pages set their own title; it becomes "Title · Jobtiva".
    title: { default: fallbackTitle, template: `%s · ${appName}` },
    description,
    applicationName: appName,
    // Belt and braces for non-production hosts (robots.txt already blocks them).
    ...(isIndexable() ? {} : { robots: { index: false, follow: false } }),
    openGraph: { type: "website", siteName: appName, title: fallbackTitle, description, locale: "en_IN" },
    twitter: { card: "summary_large_image", title: fallbackTitle, description },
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
      </body>
    </html>
  );
}
