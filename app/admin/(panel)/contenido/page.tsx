import type { Metadata } from "next";
import { Suspense } from "react";
import { saveSettings } from "@/app/admin/actions/settings";
import { SubmitButton } from "@/components/admin/buttons";
import { ContentTabs } from "@/components/admin/ContentTabs";
import { MediaField, MediaLibrary } from "@/components/admin/media";
import { Field, Flash, PageHeader, Section, Skeleton } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { listMedia } from "@/lib/admin/media";
import { getSettings } from "@/lib/catalog/queries";
import { SITE_IMAGE_SLOTS, type SiteImageKey } from "@/lib/settings/types";
import { adminPath } from "@/lib/admin/paths";

export const metadata: Metadata = { title: "Contenido del sitio" };

export default function ContentPage({ searchParams }: PageProps<"/admin/contenido">) {
  return (
    <>
      <PageHeader title="Contenido del sitio" subtitle="Video de portada, fotos de las secciones y cifras destacadas. Los textos de tours y cabañas se editan en sus propias secciones." />
      <ContentTabs current={adminPath("/contenido")} />
      <Suspense fallback={<Skeleton rows={4} />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const [settings, library, query] = await Promise.all([getSettings(), listMedia(), searchParams]);
  const returnTo = <input type="hidden" name="returnTo" value={adminPath("/contenido")} />;

  return (
    <MediaLibrary items={library}>
      <div className="flex flex-col gap-6">
        <Flash query={query} />

        <Section id="hero" title="Portada" hint="Video en bucle de la página de inicio. Usa MP4 (H.264) sin audio: unos 3 MB para escritorio y 1 MB para celular. La imagen se muestra mientras carga el video.">
          <form action={saveSettings} className="grid gap-6">
            <input type="hidden" name="section" value="hero" />
            {returnTo}
            <div className="grid gap-6 lg:grid-cols-2">
              <MediaField name="videoDesktop" label="Video para escritorio" kind="video" defaultValue={settings.hero.videoDesktop} />
              <MediaField name="videoMobile" label="Video para celular" kind="video" defaultValue={settings.hero.videoMobile} hint="Si lo dejas vacío se usa el de escritorio." />
              <MediaField name="poster" label="Imagen de portada" defaultValue={settings.hero.poster} />
            </div>
            <div>
              <SubmitButton>Guardar portada</SubmitButton>
            </div>
          </form>
        </Section>

        <Section id="images" title="Fotos de las secciones" hint="Cada espacio del sitio con su foto actual. Sube una nueva o elige una de la biblioteca.">
          <form action={saveSettings} className="grid gap-6">
            <input type="hidden" name="section" value="images" />
            {returnTo}
            <div className="grid gap-x-6 gap-y-5 lg:grid-cols-2">
              {(Object.entries(SITE_IMAGE_SLOTS) as [SiteImageKey, string][]).map(([key, label]) => (
                <MediaField key={key} name={key} label={label} defaultValue={settings.images[key]} />
              ))}
            </div>
            <div>
              <SubmitButton>Guardar fotos</SubmitButton>
            </div>
          </form>
        </Section>

        <Section id="stats" title="Cifras destacadas" hint="Se muestran en inicio y en «Nosotros». Deja vacía la que no quieras mostrar.">
          <form action={saveSettings} className="grid gap-4">
            <input type="hidden" name="section" value="stats" />
            {returnTo}
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Calificación de viajeros">
                <input name="rating" defaultValue={settings.stats.rating} placeholder="4.9" className="field" />
              </Field>
              <Field label="Viajeros recibidos">
                <input name="travelers" defaultValue={settings.stats.travelers} placeholder="250+" className="field" />
              </Field>
              <Field label="Tours al año">
                <input name="tours" defaultValue={settings.stats.tours} placeholder="12" className="field" />
              </Field>
            </div>
            <div>
              <SubmitButton>Guardar cifras</SubmitButton>
            </div>
          </form>
        </Section>
      </div>
    </MediaLibrary>
  );
}
