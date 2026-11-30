import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { WhatsAppButton } from "@/components/layout/WhatsAppButton";
import { getSettings } from "@/lib/catalog/queries";
import { locales } from "@/lib/i18n/config";
import { getDictionary, getI18n } from "@/lib/i18n/server";
import { whatsappUrl } from "@/lib/settings/types";
import "../globals.css";

const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit" });

export async function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  const { brand } = await getSettings();
  return {
    title: { default: t.meta.title, template: `%s · ${brand.name}` },
    description: t.meta.description,
  };
}

export default async function RootLayout({ children }: LayoutProps<"/[lang]">) {
  const { locale, t } = await getI18n();
  const { brand } = await getSettings();

  return (
    <html lang={locale} className={outfit.variable}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-surface focus:p-3"
        >
          {t.nav.skipToContent}
        </a>
        <SiteHeader />
        <main id="main" className="flex-1">
          {children}
        </main>
        <SiteFooter />
        {brand.whatsapp && <WhatsAppButton href={whatsappUrl(brand.whatsapp)} label={t.common.whatsapp} />}
      </body>
    </html>
  );
}
