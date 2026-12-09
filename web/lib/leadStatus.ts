// Constantes de statut extraites de lib/leads.ts pour pouvoir être
// importées en valeur (pas seulement en type) depuis un composant client
// (LeadsTab) sans embarquer les dépendances serveur de lib/leads.ts
// (firebase-admin, fs, crypto...) dans le bundle navigateur.

// Cycle de vie d'une demande reçue : nouvelle (pas encore traitée) → acceptée
// (contact/fiche enregistré) → en cours (suivi en cours) → clôturée (traitée
// jusqu'au bout), ou refusée/archivée (jamais supprimée, juste masquée du
// flux actif — l'historique client est toujours conservé).
export type LeadStatus = "new" | "accepted" | "in_progress" | "closed" | "refused_archived";

export const LEAD_STATUSES: LeadStatus[] = ["new", "accepted", "in_progress", "closed", "refused_archived"];
