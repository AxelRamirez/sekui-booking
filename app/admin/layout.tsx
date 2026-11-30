import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import "../globals.css";

const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit" });

export const metadata: Metadata = {
  title: { default: "Panel · Sekui", template: "%s · Panel Sekui" },
  robots: { index: false, follow: false },
};

/** Root layout of the back office. Staff work in Spanish, so it has no locale segment. */
export default function AdminRootLayout({ children }: LayoutProps<"/admin">) {
  return (
    <html lang="es" className={outfit.variable}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
