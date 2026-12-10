import type { Metadata } from "next";
import "./globals.css";
import AppNavigation from "@/components/AppNavigation";

export const metadata: Metadata = {
  title: "ResiScan — Anti-Lost Scan & Monitoring Resi",
  description:
    "Aplikasi monitoring serah terima paket, validasi anti-duplikat resi, dan audit lost scan untuk SPX, J&T, dan JNT Cargo.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        <AppNavigation />
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-12">
          {children}
        </main>
      </body>
    </html>
  );
}
