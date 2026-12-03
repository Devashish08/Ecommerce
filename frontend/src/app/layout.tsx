import type { Metadata } from "next";
import { Noto_Sans, Noto_Sans_Kannada } from "next/font/google";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { TelemetryProvider } from "@/components/TelemetryProvider";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

// One family covers Latin and Devanagari; Kannada needs its own.
const notoSans = Noto_Sans({
  variable: "--font-noto-sans",
  subsets: ["latin", "devanagari"],
  display: "swap",
});

const notoSansKannada = Noto_Sans_Kannada({
  variable: "--font-noto-sans-kannada",
  subsets: ["kannada"],
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "Multi-Shop Ecommerce",
  description: "Local multi-shop ecommerce storefront and admin dashboard",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${notoSans.variable} ${notoSansKannada.variable} font-sans antialiased`}
      >
        <TelemetryProvider>
          <AuthProvider>{children}</AuthProvider>
        </TelemetryProvider>
        <Toaster />
      </body>
    </html>
  );
}
