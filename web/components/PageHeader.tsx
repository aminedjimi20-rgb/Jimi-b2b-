import { ReactNode } from "react";
import { Container } from "@/components/ui/Container";

/** En-tête des pages intérieures : même langage visuel que le Hero
 *  (grille, halo, apparition en cascade), en version compacte. */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow?: string;
  title: ReactNode;
  subtitle?: ReactNode;
}) {
  return (
    <section className="relative isolate overflow-hidden border-b border-[var(--color-border)] bg-[var(--color-ink)] py-12 text-white md:py-20">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="industrial-grid-bg hero-grid absolute inset-0 opacity-70" />
        <div
          className="hero-orb absolute -end-32 -top-32 h-[380px] w-[380px] rounded-full opacity-20 blur-3xl"
          style={{ background: "radial-gradient(circle, var(--color-accent), transparent 70%)" }}
        />
        <div className="diagonal-accent absolute inset-x-0 bottom-0 h-1 opacity-70" />
      </div>
      <Container>
        <div className="max-w-2xl">
          {eyebrow && (
            <p className="animate-fade-up mb-3 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-accent-2)]">
              <span aria-hidden="true" className="h-px w-6 bg-[var(--color-accent-2)]" />
              {eyebrow}
            </p>
          )}
          <h1
            className="animate-fade-up text-[1.85rem] font-extrabold leading-tight tracking-tight text-balance md:text-[2.6rem]"
            style={{ animationDelay: "80ms" }}
          >
            {title}
          </h1>
          {subtitle && (
            <p
              className="animate-fade-up mt-4 text-base leading-relaxed text-pretty text-slate-300 md:text-lg"
              style={{ animationDelay: "160ms" }}
            >
              {subtitle}
            </p>
          )}
        </div>
      </Container>
    </section>
  );
}
