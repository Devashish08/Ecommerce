import { Noto_Sans, Noto_Sans_Kannada } from "next/font/google";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { TelemetryProvider } from "@/components/TelemetryProvider";
import { Toaster } from "@/components/ui/sonner";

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

export function RootShell({ locale, children }: { locale: string; children: React.ReactNode }) {
  return (
    <html lang={locale}>
      <body className={`${notoSans.variable} ${notoSansKannada.variable} font-sans antialiased`}>
        <TelemetryProvider>
          <AuthProvider>{children}</AuthProvider>
        </TelemetryProvider>
        {/* At the top, so a message never covers the fixed cart bar or action row of a phone. */}
        <Toaster position="top-center" />
      </body>
    </html>
  );
}
