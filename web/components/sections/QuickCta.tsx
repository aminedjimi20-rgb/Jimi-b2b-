import { getTranslations } from "next-intl/server";
import { Container } from "@/components/ui/Container";
import { Reveal, stagger } from "@/components/motion/Reveal";
import { Link } from "@/i18n/navigation";
import { Search, Tag, Wrench, ArrowRight } from "lucide-react";

const cards = [
  { key: "buy", href: "/acheter-machine", icon: Search, tone: "accent" },
  { key: "sell", href: "/vendre-machine", icon: Tag, tone: "accent2" },
  { key: "service", href: "/services", icon: Wrench, tone: "warn" },
] as const;

const toneClasses: Record<string, string> = {
  accent: "bg-blue-50 text-[var(--color-accent)]",
  accent2: "bg-teal-50 text-[var(--color-accent-2)]",
  warn: "bg-amber-50 text-[var(--color-warn)]",
};

export async function QuickCta() {
  const t = await getTranslations("quickCta");

  return (
    <section className="relative z-10 -mt-8 md:-mt-14">
      <Container>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 md:gap-4">
          {cards.map(({ key, href, icon: Icon, tone }, i) => (
            <Reveal key={key} variant="scale" delay={200 + stagger(i)}>
              <Link
                href={href}
                className="card-motion group grid h-full grid-cols-[auto_1fr] items-start gap-x-4 rounded-xl border border-[var(--color-border)] bg-white p-5 shadow-lg shadow-slate-900/5 md:flex md:flex-col md:p-6"
              >
                <span className={`icon-pop row-span-3 flex h-11 w-11 items-center justify-center rounded-lg group-hover:text-white md:h-12 md:w-12 ${toneClasses[tone]}`}>
                  <Icon size={22} />
                </span>
                <h3 className="text-base font-bold text-[var(--color-ink)] md:mt-4 md:text-lg">{t(`${key}.title`)}</h3>
                <p className="mt-1 text-sm leading-relaxed text-[var(--color-text-muted)] md:mt-1.5">
                  {t(`${key}.desc`)}
                </p>
                <span className="mt-3 inline-flex items-center gap-1.5 justify-self-start text-sm font-semibold text-[var(--color-accent)] md:mt-4">
                  {t(`${key}.action`)}
                  <ArrowRight size={15} className="transition-transform rtl:rotate-180 group-hover:translate-x-1 rtl:group-hover:-translate-x-1" />
                </span>
              </Link>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
