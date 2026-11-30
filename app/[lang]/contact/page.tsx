import type { Metadata } from "next";
import { InquiryForm } from "@/components/forms/InquiryForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Photo } from "@/components/ui/Photo";
import { getSettings } from "@/lib/catalog/queries";
import { getDictionary, getI18n } from "@/lib/i18n/server";
import { whatsappUrl } from "@/lib/settings/types";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.contact.title, description: t.contact.subtitle };
}

export default async function ContactPage() {
  const { locale, t } = await getI18n();
  const c = t.contact;
  const { brand, images } = await getSettings();
  const details: { label: string; value: string; href?: string }[] = [
    { label: c.details.address, value: brand.address },
    { label: c.details.email, value: brand.email, href: `mailto:${brand.email}` },
    { label: c.details.whatsapp, value: brand.whatsapp, href: whatsappUrl(brand.whatsapp) },
    { label: c.details.hours, value: c.details.hoursValue },
  ].filter((item) => item.value);

  return (
    <>
      <PageHeader title={c.title} subtitle={c.subtitle} />
      <section className="container-page grid gap-10 pb-24 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="flex flex-col gap-8">
          <dl className="grid gap-6">
            {details.map((item) => (
              <div key={item.label} className="border-t border-line pt-4">
                <dt className="label">{item.label}</dt>
                <dd className="text-lg">
                  {item.href ? (
                    <a href={item.href} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                      {item.value}
                    </a>
                  ) : (
                    item.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <div className="relative aspect-[4/3] overflow-hidden rounded-card">
            <Photo src={images.contact} alt="" sizes="(min-width: 1024px) 40vw, 100vw" />
          </div>
        </div>
        <InquiryForm locale={locale} copy={c.form} />
      </section>
    </>
  );
}
