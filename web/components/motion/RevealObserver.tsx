"use client";

import { useEffect } from "react";

/**
 * Observateur unique pour toutes les animations "reveal au scroll" du site.
 *
 * Les composants serveur posent simplement `data-reveal` (voir <Reveal />) :
 * aucun composant n'a besoin de devenir client pour être animé. Un seul
 * IntersectionObserver est créé pour toute la page (coût mobile minimal),
 * et un MutationObserver prend en charge les éléments ajoutés après coup
 * (navigation client, filtres des catalogues, "voir plus"...).
 *
 * L'état visible est marqué par l'attribut `data-inview` ; le CSS
 * (app/globals.css) ne masque les éléments que si JS est actif et que
 * l'utilisateur n'a pas demandé prefers-reduced-motion.
 */
export function RevealObserver() {
  useEffect(() => {
    const reveal = (el: Element) => el.setAttribute("data-inview", "");

    if (!("IntersectionObserver" in window)) {
      document.querySelectorAll("[data-reveal]").forEach(reveal);
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            reveal(entry.target);
            io.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );

    const scan = (root: ParentNode) => {
      root.querySelectorAll("[data-reveal]:not([data-inview])").forEach((el) => io.observe(el));
    };

    scan(document);

    let frame = 0;
    const mo = new MutationObserver(() => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        scan(document);
      });
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      io.disconnect();
      mo.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return null;
}
