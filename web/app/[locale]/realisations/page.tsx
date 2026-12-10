import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { buildAlternates } from "@/lib/seo";
import { Container } from "@/components/ui/Container";
import { PageHeader } from "@/components/PageHeader";
import { ProjectCard } from "@/components/ProjectCard";
import { EmptyState } from "@/components/EmptyState";
import { getPublicProjects } from "@/lib/data";
import { buildWhatsAppLink } from "@/config/site.config";
import { ClipboardList } from "lucide-react";
import { Reveal, stagger } from "@/components/motion/Reveal";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "realisations" });
  return {
    title: t("pageTitle"),
    description: t("pageSubtitle"),
    alternates: buildAlternates("/realisations", locale),
  };
}

export default async function RealisationsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("realisations");
  const tw = await getTranslations("whatsappMessages");
  const tc = await getTranslations("cta");
  const te = await getTranslations("eyebrows");
  const projects = await getPublicProjects();

  return (
    <>
      <PageHeader eyebrow={te("portfolio")} title={t("pageTitle")} subtitle={t("pageSubtitle")} />
      <section className="py-12 md:py-16">
        <Container>
          {projects.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title={t("emptyState.title")}
              subtitle={t("emptyState.subtitle")}
              whatsappHref={buildWhatsAppLink(tw("serviceQuote"))}
              whatsappLabel={tc("whatsapp")}
            />
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {projects.map((project, i) => (
                <Reveal key={project.id} variant="scale" delay={stagger(i)}>
                  <ProjectCard project={project} index={i} />
                </Reveal>
              ))}
            </div>
          )}
        </Container>
      </section>
    </>
  );
}
