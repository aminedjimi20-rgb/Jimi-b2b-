import { getTranslations } from "next-intl/server";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/motion/Reveal";
import { SectionHeading } from "@/components/ui/SectionHeading";

export async function ProcessTimeline() {
  const t = await getTranslations("home.process");
  const te = await getTranslations("eyebrows");
  const steps = t.raw("steps") as { number: string; title: string; desc: string }[];

  return (
    <section className="py-16 md:py-28">
      <Container>
        <SectionHeading eyebrow={te("method")} title={t("title")} subtitle={t("subtitle")} />

        <div className="relative mt-14 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-6 lg:gap-4">
          <div aria-hidden="true" className="absolute top-6 hidden h-px w-full bg-[var(--color-border)] lg:block" />
          <Reveal
            variant="line"
            delay={150}
            className="absolute top-6 hidden h-0.5 w-full -translate-y-px bg-gradient-to-r from-[var(--color-accent)] to-[var(--color-accent-2)] lg:block rtl:bg-gradient-to-l"
          />
          {/* Ligne verticale (mobile/tablette) qui relie les étapes */}
          <div aria-hidden="true" className="absolute inset-y-6 start-6 w-px bg-[var(--color-border)] sm:hidden" />
          {steps.map((step, i) => (
            <Reveal key={step.number} delay={150 + i * 110} className="relative grid grid-cols-[3rem_1fr] gap-x-4 sm:block">
              <div className="relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-[var(--color-accent)] bg-white text-sm font-extrabold text-[var(--color-accent)] shadow-[0_0_0_6px_white]">
                {step.number}
              </div>
              <div>
                <h3 className="mt-2.5 text-base font-bold text-[var(--color-ink)] sm:mt-4">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-text-muted)]">
                  {step.desc}
                </p>
              </div>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
