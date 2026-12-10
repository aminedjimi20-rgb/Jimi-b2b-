import type { CSSProperties } from "react";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { KineticText } from "@/components/motion/KineticText";
import { Link } from "@/i18n/navigation";
import { buildWhatsAppLink } from "@/config/site.config";
import {
  ShoppingCart,
  MessageCircle,
  ShieldCheck,
  Tag,
  PackageSearch,
  FileText,
  Megaphone,
  Factory,
  Cog,
  Box,
  Warehouse,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

/** Étincelles du décor : positions fixes (rendu serveur déterministe,
 *  aucun Math.random → aucune erreur d'hydratation). */
const SPARKS = [
  { left: "8%", t: "7s", delay: "0s", dx: "14px" },
  { left: "19%", t: "9s", delay: "2.4s", dx: "-10px" },
  { left: "31%", t: "8s", delay: "4.1s", dx: "8px" },
  { left: "46%", t: "10s", delay: "1.2s", dx: "-16px" },
  { left: "58%", t: "7.5s", delay: "3.3s", dx: "12px" },
  { left: "71%", t: "9.5s", delay: "0.8s", dx: "-8px" },
  { left: "83%", t: "8.5s", delay: "5s", dx: "10px" },
  { left: "93%", t: "11s", delay: "2s", dx: "-12px" },
];

/** Cartes flottantes (grand écran uniquement) : rappel des 4 domaines,
 *  posées en légère rotation comme les captures animées des références. */
const FLOAT_CARDS: {
  href: string;
  icon: LucideIcon;
  labelKey: string;
  pos: string;
  r: string;
  delay: string;
}[] = [
  { href: "/machines", icon: Factory, labelKey: "home.categories.machines.label", pos: "start-6 top-24", r: "-6deg", delay: "0.7s" },
  { href: "/pieces-industrielles", icon: Cog, labelKey: "home.categories.pieces.label", pos: "start-16 bottom-56", r: "4deg", delay: "0.95s" },
  { href: "/pieces-industrielles/moules", icon: Box, labelKey: "home.categories.moules.label", pos: "end-8 top-28", r: "5deg", delay: "1.1s" },
  { href: "/terrains-locaux-industriels", icon: Warehouse, labelKey: "home.categories.terrains.label", pos: "end-12 bottom-60", r: "-4deg", delay: "1.3s" },
];

const ghostOnDark = "!bg-white/[0.04] !text-white !border-white/20 hover:!border-white/60 hover:!bg-white/10 backdrop-blur-sm";

export async function Hero() {
  const t = await getTranslations();
  const waLink = buildWhatsAppLink(t("whatsappMessages.generalContact"));

  const secondary = [
    { href: "/acheter", icon: PackageSearch, label: t("cta.requestEquipment") },
    { href: "/recherches", icon: Megaphone, label: t("cta.seeWanted") },
    { href: "/contact", icon: FileText, label: t("cta.getQuote") },
  ];

  return (
    <section className="relative isolate overflow-hidden bg-[var(--color-ink)] text-white">
      {/* ---- Décor (purement visuel, ignoré par les lecteurs d'écran) ---- */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="industrial-grid-bg hero-grid absolute inset-0" />
        <div
          className="hero-orb parallax-fast absolute -end-40 -top-40 h-[520px] w-[520px] rounded-full opacity-25 blur-3xl"
          style={{ background: "radial-gradient(circle, var(--color-accent), transparent 70%)" }}
        />
        <div
          className="hero-orb hero-orb--alt parallax-slow absolute -bottom-40 -start-24 h-[420px] w-[420px] rounded-full opacity-20 blur-3xl"
          style={{ background: "radial-gradient(circle, var(--color-accent-2), transparent 70%)" }}
        />
        <div className="hero-beam absolute inset-x-0 top-0" />
        <div className="absolute inset-x-0 bottom-0 hidden h-64 md:block">
          {SPARKS.map((s, i) => (
            <span
              key={i}
              className="hero-spark"
              style={{ left: s.left, "--t": s.t, "--delay": s.delay, "--dx": s.dx } as CSSProperties}
            />
          ))}
        </div>
        <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-b from-transparent to-[var(--color-ink)]" />
      </div>

      {/* ---- Cartes flottantes (xl+) ---- */}
      <div className="absolute inset-y-0 left-1/2 hidden w-full max-w-[1480px] -translate-x-1/2 xl:block">
        {FLOAT_CARDS.map(({ href, icon: Icon, labelKey, pos, r, delay }) => (
          <Link
            key={href}
            href={href}
            tabIndex={-1}
            aria-hidden="true"
            className={`hero-float-card group absolute ${pos} flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.06] px-4 py-3 shadow-2xl shadow-black/40 backdrop-blur-md transition-colors hover:border-white/30 hover:bg-white/10`}
            style={{ "--r": r, "--delay": delay } as CSSProperties}
          >
            <span className="icon-pop flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-[#8fd0ff]">
              <Icon size={18} />
            </span>
            <span className="text-sm font-semibold text-slate-100">{t(labelKey)}</span>
          </Link>
        ))}
      </div>

      <Container className="relative py-14 sm:py-20 md:py-28 lg:py-32">
        <div className="hero-content mx-auto max-w-3xl text-center">
          <span className="animate-fade-up mx-auto inline-flex max-w-full items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-200 backdrop-blur-sm sm:px-4 sm:text-xs">
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--color-accent-2)] opacity-60 motion-reduce:hidden" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--color-accent-2)]" />
            </span>
            <span className="truncate">{t("hero.badge")}</span>
            <ShieldCheck size={14} className="hidden shrink-0 text-[var(--color-accent-2)] sm:block" />
          </span>

          <h1 className="mt-6 text-[2rem] font-extrabold leading-[1.12] tracking-tight text-balance sm:text-5xl md:text-[3.4rem] lg:text-[3.8rem]">
            <KineticText text={t("hero.title")} highlightLast={Number(t("hero.titleHighlightWords"))} />
          </h1>

          <p
            className="animate-fade-up mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-300 text-pretty md:mt-6 md:text-lg"
            style={{ animationDelay: "650ms" }}
          >
            {t("hero.subtitle")}
          </p>

          {/* CTA principaux : hiérarchie claire (2 actions métier + WhatsApp) */}
          <div
            className="animate-fade-up mx-auto mt-8 grid max-w-md grid-cols-2 gap-3 sm:flex sm:max-w-none sm:flex-wrap sm:items-center sm:justify-center md:mt-10"
            style={{ animationDelay: "780ms" }}
          >
            <Button href="/catalogue" size="lg" icon={<ShoppingCart size={18} />} className="!px-5 sm:!px-7">
              {t("cta.acheter")}
            </Button>
            <Button
              href="/vendre-equipement"
              size="lg"
              variant="primary"
              className="!bg-[var(--color-accent-2)] hover:!bg-[#00968a] !px-5 sm:!px-7"
              icon={<Tag size={18} />}
            >
              {t("cta.vendre")}
            </Button>
            <Button
              href={waLink}
              external
              size="lg"
              variant="whatsapp"
              icon={<MessageCircle size={18} />}
              className="col-span-2"
            >
              {t("cta.whatsapp")}
            </Button>
          </div>

          {/* Actions secondaires : plus discrètes pour ne pas noyer les principales */}
          <div
            className="animate-fade-up mt-4 flex flex-wrap items-center justify-center gap-2"
            style={{ animationDelay: "880ms" }}
          >
            {secondary.map(({ href, icon: Icon, label }) => (
              <Button
                key={href}
                href={href}
                size="sm"
                variant="outline"
                className={`${ghostOnDark} !rounded-full !px-3.5 !py-2 text-xs sm:text-sm`}
                icon={<Icon size={14} />}
              >
                {label}
              </Button>
            ))}
          </div>

          <div
            className="animate-fade-up mx-auto mt-10 grid max-w-2xl grid-cols-3 gap-2 border-t border-white/10 pt-6 sm:gap-6 md:mt-14 md:pt-8"
            style={{ animationDelay: "980ms" }}
          >
            {[
              [t("hero.stat1Value"), t("hero.stat1Label")],
              [t("hero.stat2Value"), t("hero.stat2Label")],
              [t("hero.stat3Value"), t("hero.stat3Label")],
            ].map(([value, label], i) => (
              <div key={i} className="min-w-0">
                <p className="text-base font-bold text-white sm:text-xl md:text-2xl">{value}</p>
                <p className="mt-1 text-[11px] leading-snug text-slate-400 sm:text-xs md:text-sm">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </Container>
    </section>
  );
}
