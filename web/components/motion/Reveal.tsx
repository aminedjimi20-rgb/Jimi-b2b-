import type { CSSProperties, ElementType, ReactNode } from "react";

type RevealVariant = "up" | "scale" | "fade" | "line";

/**
 * Enveloppe "apparition au scroll", utilisable depuis un composant serveur.
 * `delay` (ms) sert à décaler les éléments d'une grille (effet cascade).
 * L'animation elle-même est entièrement en CSS (voir app/globals.css).
 */
export function Reveal({
  children,
  as: Tag = "div",
  variant = "up",
  delay = 0,
  className,
  style,
}: {
  children?: ReactNode;
  as?: ElementType;
  variant?: RevealVariant;
  delay?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <Tag
      data-reveal={variant === "up" ? "" : variant}
      className={className}
      style={{ ...style, "--d": `${delay}ms` } as CSSProperties}
    >
      {children}
    </Tag>
  );
}

/** Délai de cascade calculé sur la position dans la rangée : les cartes
 *  d'une même ligne apparaissent en vague, et la 20e carte d'un catalogue
 *  n'attend pas plus que la 2e. */
export function stagger(index: number, columns = 3, step = 80): number {
  return (index % columns) * step;
}
