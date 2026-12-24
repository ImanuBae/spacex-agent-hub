import "./globals.css";
import "./landing/relay-fonts/fonts.css";
import type { Metadata } from "next";
import { SPACE_X_SHARE_IMAGE } from "./brand-share-metadata";
import { Suspense } from "react";
import { inter } from "./ui/fonts";
import ChatWidget from "./chat/ChatWidget";
import CardMotion from "./ui/CardMotion";

export const metadata: Metadata = {
  openGraph: { images: [SPACE_X_SHARE_IMAGE] },
  twitter: { card: "summary_large_image", images: [SPACE_X_SHARE_IMAGE.url] },
  title: "SpaceX Agent Hub",
  description: "Hệ thống quản trị và điều phối",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi" className={inter.variable}>
      <body className="bg-[#060d1e] text-[#f8fafc] antialiased">
        {children}
        <Suspense fallback={null}><ChatWidget /></Suspense>
        <Suspense fallback={null}><CardMotion /></Suspense>
      </body>
    </html>
  );
}
