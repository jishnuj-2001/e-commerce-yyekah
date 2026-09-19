import type { Metadata } from "next";
import Script from "next/script";
import { Suspense } from "react";
import { Cormorant_Garamond, Outfit } from "next/font/google";
import "./globals.css";
import Header from "@/components/header";
import HeaderFallback from "@/components/header-fallback";
import Footer from "@/components/footer";
import LoginModal from "@/components/login-modal";
import BagDrawer from "@/components/bag-drawer";
import SearchModal from "@/components/search-modal";
import AuthProvider from "@/components/auth-provider";
import MarketProvider from "@/components/market-provider";
import ChunkRecovery from "@/components/chunk-recovery";
import MarketSwitchOverlay from "@/components/market-switch-overlay";
import PageTransition from "@/components/page-transition";
import ToastHost from "@/components/toast-host";
import EngagementNudge from "@/components/engagement-nudge";
import MaintenanceGate from "@/components/maintenance-gate";
import CookieBanner from "@/components/cookie-banner";
import BrandTheme from "@/components/brand-theme";
import { marketDeepLinkInlineScript } from "@/lib/market-deep-link-script";

const display = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-display",
});

const sans = Outfit({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  variable: "--font-sans",
});

const siteTitle = "YYEKAH · Clothing that feels like home";
const siteDescription =
  "Indian slow fashion. Originals we design, Selects we curate. Buy less. Choose better. Wear longer.";
const siteUrl = "https://www.yyekah.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: siteTitle,
    template: "%s · YYEKAH",
  },
  description: siteDescription,
  applicationName: "YYEKAH",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/brand/favicon-512.png?v=8", sizes: "512x512", type: "image/png" },
      { url: "/brand/favicon-32.png?v=8", sizes: "32x32", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180" },
      { url: "/brand/favicon-512.png?v=8", sizes: "512x512" },
    ],
    shortcut: ["/favicon.ico"],
  },
  openGraph: {
    type: "website",
    siteName: "YYEKAH",
    title: siteTitle,
    description: siteDescription,
    images: [
      {
        url: "/brand/favicon-512.png?v=8",
        width: 512,
        height: 512,
        alt: "YYEKAH",
      },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <Script src="/runtime-config.js" strategy="beforeInteractive" />
        <script
          dangerouslySetInnerHTML={{ __html: marketDeepLinkInlineScript() }}
        />
        <link
          rel="preconnect"
          href="https://assets.dev.yyekah.com"
          crossOrigin="anonymous"
        />
        <link rel="dns-prefetch" href="https://assets.dev.yyekah.com" />
        <link
          rel="preconnect"
          href="https://d2efygl3g5pghj.cloudfront.net"
          crossOrigin="anonymous"
        />
        <link rel="dns-prefetch" href="https://d2efygl3g5pghj.cloudfront.net" />
      </head>
      <body
        className={`${display.variable} ${sans.variable} antialiased`}
        suppressHydrationWarning
      >
        <AuthProvider>
          <MarketProvider>
          <ChunkRecovery />
          <BrandTheme />
          <MarketSwitchOverlay />
          <ToastHost />
          <Suspense fallback={null}>
            <EngagementNudge />
          </Suspense>
          <div className="relative flex min-h-screen min-w-0 flex-col bg-paper">
            <a href="#main-content" className="skip-link">
              Skip to content
            </a>
            <Suspense fallback={<HeaderFallback />}>
              <Header />
            </Suspense>
            <div
              id="main-content"
              tabIndex={-1}
              className="relative z-0 min-w-0 flex-1 outline-none"
            >
              <MaintenanceGate>
                <PageTransition>{children}</PageTransition>
              </MaintenanceGate>
            </div>
            <Footer />
          </div>
          <LoginModal />
          <CookieBanner />
          <BagDrawer />
          <Suspense fallback={null}>
            <SearchModal />
          </Suspense>
          </MarketProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
