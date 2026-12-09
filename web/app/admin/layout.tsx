import type { Metadata } from "next";
import "../globals.css";

export const metadata: Metadata = {
  title: "Administration — JIMI Industrie",
  robots: { index: false, follow: false },
};

// Jamais son propre <html>/<body> : ces routes sont imbriquées sous
// app/layout.tsx (racine), qui les fournit déjà — un deuxième <html>/<body>
// ici est une imbrication HTML invalide qui déclenche une erreur
// d'hydratation React sur CHAQUE page admin (le rendu SSR est alors rejeté
// et reconstruit côté client, avec un contenu qui apparaît avec un délai
// variable selon les cas).
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-[var(--color-surface-2)] text-[var(--color-text)]">{children}</div>;
}
