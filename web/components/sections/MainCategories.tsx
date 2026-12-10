import { getTranslations } from "next-intl/server";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Reveal, stagger } from "@/components/motion/Reveal";
import { Link } from "@/i18n/navigation";
import { Factory, Cog, Box, Zap, Droplet, Bot, Wrench, RefreshCw, ArrowRight, Warehouse } from "lucide-react";
import type { LucideIcon } from "lucide-react";

/** Les 4 domaines "cœur" (catalogues) sont mis en avant, les spécialités
 *  techniques suivent en cartes compactes. */
const PRIMARY: { key: string; href: string; icon: LucideIcon }[] = [
  { key: "machines", href: "/machines", icon: Factory },
  { key: "pieces", href: "/pieces-industrielles", icon: Cog },
  { key: "moules", href: "/pieces-industrielles/moules", icon: Box },
  { key: "terrains", href: "/terrains-locaux-industriels", icon: Warehouse },
];

const SECONDARY: { key: string; href: string; icon: LucideIcon }[] = [
  { key: "electrique", href: "/pieces-industrielles/electrique", icon: Zap },
  { key: "hydraulique", href: "/pieces-industrielles/hydraulique", icon: Droplet },
  { key: "automatisation", href: "/services/automatisation-industrielle", icon: Bot },
  { key: "maintenance", href: "/services/maintenance-depannage", icon: Wrench },
  { key: "retrofit", href: "/services/renovation-machine-injection", icon: RefreshCw },
];

export async function MainCategories() {
  const t = await getTranslations("home.categories");

  return (
    <section className="py-16 md:py-28">
      <Container>
        <SectionHeading eyebrow={t("eyebrow")} title={t("title")} subtitle={t("subtitle")} />

        <div className="mt-10 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {PRIMARY.map(({ key, href, icon: Icon }, i) => (
            <Reveal key={key} variant="scale" delay={stagger(i, 4)}>
              <Link
                href={href}
                className="card-motion group relative flex h-full flex-col gap-4 overflow-hidden rounded-2xl border border-white/5 bg-[var(--color-ink)] p-5 text-white shadow-sm sm:p-6"
              >
                <div
                  aria-hidden="true"
                  className="industrial-grid-bg pointer-events-none absolute inset-0 opacity-60"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -end-10 -top-10 h-32 w-32 rounded-full opacity-30 blur-2xl transition-opacity duration-500 group-hover:opacity-60"
                  style={{ background: "radial-gradient(circle, var(--color-accent), transparent 70%)" }}
                />
                <span className="icon-pop relative flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-[#8fd0ff] group-hover:text-white sm:h-12 sm:w-12">
                  <Icon size={22} />
                </span>
                <span className="relative text-sm font-bold leading-snug sm:text-base">{t(`${key}.label`)}</span>
                <span className="relative mt-auto inline-flex items-center gap-1 text-xs font-semibold text-[#8fd0ff]">
                  {t("viewMore")}
                  <ArrowRight
                    size={13}
                    className="transition-transform duration-300 rtl:rotate-180 group-hover:translate-x-1 rtl:group-hover:-translate-x-1"
                  />
                </span>
              </Link>
            </Reveal>
          ))}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 sm:mt-4 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          {SECONDARY.map(({ key, href, icon: Icon }, i) => (
            <Reveal
              key={key}
              variant="scale"
              delay={stagger(i, 5, 60)}
              className={i === SECONDARY.length - 1 ? "col-span-2 sm:col-span-1" : undefined}
            >
              <Link
                href={href}
                className="card-motion group flex h-full items-center gap-3 rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm"
              >
                <span className="icon-pop flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--color-ink)] text-white">
                  <Icon size={18} />
                </span>
                <span className="min-w-0 text-sm font-bold leading-snug text-[var(--color-ink)]">{t(`${key}.label`)}</span>
              </Link>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
