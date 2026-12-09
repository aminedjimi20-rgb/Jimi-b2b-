/** Transformation prefixes Cloudinary reconnaît (liste non exhaustive mais
 *  couvre tous les cas réalistes) — sert à détecter qu'une URL contient déjà
 *  une transformation, pour ne jamais en ajouter une seconde. */
const TRANSFORM_PREFIX_RE =
  /^(f|q|w|h|c|g|e|l|t|dpr|ar|b|bo|co|fl|o|r|sp|u|vc|br|so|eo|x|y|z|a|du|if|page)_/;

const CLOUDINARY_UPLOAD_RE = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/(?:image|video)\/upload\/)(.*)$/;

/**
 * Insère `f_auto,q_auto,w_<width>` juste après `/upload/` dans une URL de
 * livraison Cloudinary, pour servir automatiquement le meilleur format
 * (AVIF/WebP) à la qualité optimale et à une largeur adaptée à l'affichage —
 * sans jamais toucher au fichier original stocké sur Cloudinary (c'est une
 * variante à la volée, purement côté URL).
 *
 * Ne modifie jamais :
 * - une URL qui n'est pas une URL de livraison Cloudinary (`res.cloudinary.com/.../upload/...`)
 * - une URL qui contient déjà une transformation (évite les doublons)
 *
 * Tout ce qui suit `/upload/` (version, dossier, nom de fichier, extension,
 * éventuelle query string) est préservé tel quel.
 */
export function optimizeCloudinaryUrl(url: string, width: number): string {
  const match = url.match(CLOUDINARY_UPLOAD_RE);
  if (!match) return url;

  const [, prefix, rest] = match;
  const firstSegment = rest.split("/")[0];
  if (TRANSFORM_PREFIX_RE.test(firstSegment)) return url;

  return `${prefix}f_auto,q_auto,w_${width}/${rest}`;
}
