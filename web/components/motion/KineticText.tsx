import type { CSSProperties } from "react";

/**
 * Typographie cinétique : le texte est découpé en mots, chacun monte à son
 * tour (CSS pur, aucune hydratation). Les mots restent séparés par de vrais
 * espaces dans le DOM : le texte lu par les moteurs de recherche et les
 * lecteurs d'écran est identique à la phrase d'origine (pas de doublon).
 *
 * `highlightLast` : nombre de derniers mots mis en valeur (dégradé animé),
 * à la manière des mots colorés des vidéos de référence. Fonctionne en
 * FR/EN/AR puisque la découpe se fait sur les espaces (les ligatures
 * arabes restent intactes à l'intérieur d'un mot).
 */
export function KineticText({
  text,
  highlightLast = 0,
  startIndex = 0,
}: {
  text: string;
  highlightLast?: number;
  startIndex?: number;
}) {
  const words = text.split(/\s+/).filter(Boolean);
  const firstHighlighted = words.length - highlightLast;

  return (
    <>
      {words.map((word, i) => (
        <span key={i}>
          <span
            className={i >= firstHighlighted ? "kinetic-word text-highlight" : "kinetic-word"}
            style={{ "--i": startIndex + i } as CSSProperties}
          >
            {word}
          </span>
          {i < words.length - 1 ? " " : null}
        </span>
      ))}
    </>
  );
}
