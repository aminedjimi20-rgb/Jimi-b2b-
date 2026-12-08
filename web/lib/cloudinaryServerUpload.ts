/** Upload serveur -> Cloudinary, en réutilisant le même compte et le même
 *  "upload preset" non signé que les formulaires publics (voir
 *  cloudinary/README.md et components/forms/MediaUploader.tsx) — un preset
 *  non signé accepte aussi un appel serveur, il n'exige pas que la requête
 *  vienne du navigateur.
 *
 *  Sert à relayer une photo reçue sur WhatsApp (téléchargée depuis le Graph
 *  API via lib/whatsapp.ts, jamais exposée publiquement par Meta) vers une
 *  URL Cloudinary publique — la seule forme d'URL que l'API Anthropic peut
 *  aller chercher elle-même pour l'analyse vision (voir
 *  lib/ai/anthropicProvider.ts). */
export async function uploadBufferToCloudinary(
  buffer: Buffer,
  mimeType: string,
  folder: string
): Promise<string> {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const preset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;
  if (!cloudName || !preset) {
    throw new Error(
      "Cloudinary non configuré (NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME / NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET manquants)."
    );
  }

  const formData = new FormData();
  formData.append("file", new Blob([new Uint8Array(buffer)], { type: mimeType }));
  formData.append("upload_preset", preset);
  formData.append("folder", folder);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: "POST",
    body: formData,
  });
  if (!res.ok) {
    const errorBody = await res.text().catch(() => "");
    throw new Error(`Échec de l'envoi vers Cloudinary (${res.status}) : ${errorBody}`);
  }
  const data = (await res.json()) as { secure_url?: string };
  if (!data.secure_url) {
    throw new Error("Réponse Cloudinary invalide (secure_url manquant).");
  }
  return data.secure_url;
}
