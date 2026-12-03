import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { OpsBeacon } from "@/components/OpsBeacon";
import CapacitorBackButton from "@/components/CapacitorBackButton";
import NativePush from "@/components/NativePush";
import NotifyDestination from "@/components/NotifyDestination";
import AuthFetch from "@/components/AuthFetch";
import { Analytics } from "@vercel/analytics/next";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  minimumScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "creAIve Labs",
  description: "AI-powered business management platform",
  other: {
    "tiktok-developers-site-verification": "UmF2jxkm2CWWb6QFucYaX8t9OHF7P99k",
  },
  manifest: "/manifest.json",
  formatDetection: { telephone: false, address: false, email: false },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "creAIve Labs",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <OpsBeacon />
        <CapacitorBackButton />
        <NativePush />
        <AuthFetch />
        <NotifyDestination />
        {children}
        <Analytics />
      </body>
    </html>
  );
}
