/** Upload direct navigateur -> Cloudinary, pour les photos envoyées dans le
 *  widget de chat JIMI AI (canal "web"). Même compte et même "upload
 *  preset" non signé que components/forms/MediaUploader.tsx (voir
 *  cloudinary/README.md) — dossier dédié "chat/web" pour les séparer des
 *  photos d'annonces, le preset n'étant pas verrouillé sur un dossier
 *  précis. Fichier "use client" implicite : n'est importé que par des
 *  composants client. */

const ACCEPTED_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const MAX_BYTES = 8 * 1024 * 1024; // 8 Mo — largement assez pour une photo de téléphone, bien sous la limite du preset Cloudinary (15 Mo, voir cloudinary/README.md)

export function isSupportedChatImage(file: File): boolean {
  return ACCEPTED_TYPES.includes(file.type) && file.size <= MAX_BYTES;
}

export const CHAT_IMAGE_ACCEPT = ACCEPTED_TYPES.join(",");
export const CHAT_IMAGE_MAX_BYTES = MAX_BYTES;

export async function uploadChatImage(file: File): Promise<string> {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const preset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;
  if (!cloudName || !preset) {
    throw new Error("Configuration de stockage manquante.");
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", preset);
  formData.append("folder", "chat/web");

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: "POST",
    body: formData,
  });
  if (!res.ok) {
    throw new Error("Échec de l'envoi de l'image.");
  }
  const data = (await res.json()) as { secure_url?: string };
  if (!data.secure_url) {
    throw new Error("Réponse de stockage invalide.");
  }
  return data.secure_url;
}
