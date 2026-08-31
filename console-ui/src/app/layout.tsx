import type { Metadata } from "next";
import { Plus_Jakarta_Sans, IBM_Plex_Mono } from "next/font/google";
import { AuthProvider } from "@/components/auth-provider";
import { ConfirmProvider } from "@/components/confirm-dialog";
import { ConsoleShell } from "@/components/console-shell";
import { NavigationLoadingProvider } from "@/components/navigation-loading";
import { ThemeProvider } from "@/components/theme-provider";
import { ToastProvider } from "@/components/toast";
import "./globals.css";

const sans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: {
    default: "YYEKAH Console",
    template: "%s · YYEKAH Console",
  },
  description: "Staff console for YYEKAH — orders, catalog, inventory",
  applicationName: "YYEKAH Console",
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
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <link rel="preload" href="/brand/logo-white-clear.png?v=5" as="image" />
        <link
          rel="preconnect"
          href="https://d2efygl3g5pghj.cloudfront.net"
          crossOrigin="anonymous"
        />
        <link rel="dns-prefetch" href="https://d2efygl3g5pghj.cloudfront.net" />
      </head>
      <body className={`${sans.variable} ${mono.variable} antialiased`}>
        <ThemeProvider>
          <AuthProvider>
            <ToastProvider>
              <ConfirmProvider>
                <NavigationLoadingProvider>
                  <ConsoleShell>{children}</ConsoleShell>
                </NavigationLoadingProvider>
              </ConfirmProvider>
            </ToastProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
