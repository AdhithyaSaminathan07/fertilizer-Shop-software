import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/layout";
import { ToastProvider } from "@/components/ui/toast";
import "./globals.css";

export const metadata: Metadata = {
  title: "KASI Agri Agencies | Enterprise Management System",
  description: "Enterprise Agri-business Management Platform - Prop. R. Balamurugan",
  appleWebApp: {
    capable: true,
    title: "KASI Agri",
    statusBarStyle: "default",
  },
  icons: {
    apple: "/assets/IOS-180px.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#176B3A",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="h-full antialiased bg-[#F7F9F6] text-slate-900 overflow-hidden select-auto">
        <ToastProvider>
          <AppShell>{children}</AppShell>
        </ToastProvider>
      </body>
    </html>
  );
}
