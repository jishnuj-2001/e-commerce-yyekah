import type { Metadata } from "next";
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
import RouteProgress from "@/components/route-progress";
import PageTransition from "@/components/page-transition";
import ToastHost from "@/components/toast-host";
import AuthUnauthorizedRedirect from "@/components/auth-unauthorized-redirect";
import MaintenanceGate from "@/components/maintenance-gate";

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

export const metadata: Metadata = {
  title: {
    default: "YYEKAH · Clothing that feels like home",
    template: "%s · YYEKAH",
  },
  description:
    "Indian slow fashion. Originals we design, Selects we curate. Buy less. Choose better. Wear longer.",
  applicationName: "YYEKAH",
  icons: {
    icon: [
      { url: "/brand/favicon.svg", type: "image/svg+xml" },
      { url: "/brand/favicon-32.png?v=6", sizes: "32x32", type: "image/png" },
      { url: "/brand/favicon.png?v=6", sizes: "180x180", type: "image/png" },
    ],
    apple: [{ url: "/brand/apple-touch-icon.png?v=6", sizes: "180x180" }],
    shortcut: ["/brand/favicon-32.png?v=6"],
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
          <RouteProgress />
          <ToastHost />
          <AuthUnauthorizedRedirect />
          <div className="flex min-h-screen flex-col bg-paper">
            <Suspense fallback={<HeaderFallback />}>
              <Header />
            </Suspense>
            <div className="relative z-0 flex-1">
              <MaintenanceGate>
                <PageTransition>{children}</PageTransition>
              </MaintenanceGate>
            </div>
            <Footer />
          </div>
          <LoginModal />
          <BagDrawer />
          <Suspense fallback={null}>
            <SearchModal />
          </Suspense>
        </AuthProvider>
      </body>
    </html>
  );
}
