import { ReactNode } from "react";
import clsx from "clsx";
import { Reveal } from "@/components/motion/Reveal";

export function SectionHeading({
  eyebrow,
  title,
  subtitle,
  align = "center",
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  align?: "center" | "start";
  className?: string;
}) {
  return (
    <div
      className={clsx(
        "max-w-2xl",
        align === "center" ? "mx-auto text-center" : "text-start",
        className
      )}
    >
      {eyebrow && (
        <Reveal
          variant="fade"
          className={clsx(
            "mb-3 flex items-center gap-3",
            align === "center" ? "justify-center" : "justify-start"
          )}
        >
          <Reveal
            variant="line"
            delay={120}
            className="h-px w-8 bg-gradient-to-r from-transparent to-[var(--color-accent)] rtl:bg-gradient-to-l"
          />
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-accent)]">{eyebrow}</p>
          {align === "center" && (
            <Reveal
              variant="line"
              delay={120}
              className="h-px w-8 bg-gradient-to-l from-transparent to-[var(--color-accent)] rtl:bg-gradient-to-r"
            />
          )}
        </Reveal>
      )}
      <Reveal as="h2" delay={60} className="text-[1.75rem] font-bold leading-tight tracking-tight text-balance text-[var(--color-ink)] md:text-4xl">
        {title}
      </Reveal>
      {subtitle && (
        <Reveal as="p" delay={140} className="mt-4 text-base leading-relaxed text-pretty text-[var(--color-text-muted)] md:text-lg">
          {subtitle}
        </Reveal>
      )}
    </div>
  );
}
