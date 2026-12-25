"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useLeadForm } from "./useLeadForm";
import { FieldWrapper, TextInput, TextArea, Select } from "./fields";
import { SuccessMessage, ErrorMessage, HoneypotField } from "./FormStatusMessages";
import { WhatsAppAlternative } from "./WhatsAppAlternative";
import { PhotoUploader, VideoUploader } from "./MediaUploader";
import { Button } from "@/components/ui/Button";
import { wilayas } from "@/lib/wilayas";
import type { RealEstateKind, RealEstateActivity } from "@/lib/realEstateStore";
import { Send } from "lucide-react";

const KINDS: RealEstateKind[] = ["terrain", "usine", "hangar", "local", "atelier", "autre"];
const ACTIVITIES: RealEstateActivity[] = ["vente", "location"];

/** Formulaire public "Vendre / louer un bien immobilier industriel" — crée
 *  un lead type "sell" avec equipmentType="immobilier" (voir LeadsTab.tsx,
 *  qui le convertit en fiche RealEstateListing brouillon à l'acceptation,
 *  même pattern que PartOrMoldForm pour les pièces). */
export function RealEstatePropertyForm() {
  const t = useTranslations();
  const { status, submit } = useLeadForm("sell");
  const [photos, setPhotos] = useState<string[]>([]);
  const [video, setVideo] = useState<string | null>(null);

  const uploaderLabels = {
    addPhotos: t("mediaUploader.addPhotos"),
    addVideo: t("mediaUploader.addVideo"),
    uploading: t("mediaUploader.uploading"),
    mainPhotoBadge: t("mediaUploader.mainPhotoBadge"),
    setAsMain: t("mediaUploader.setAsMain"),
    remove: t("mediaUploader.remove"),
    replace: t("mediaUploader.replace"),
    maxReached: t("mediaUploader.maxReached"),
    notConfigured: t("mediaUploader.notConfigured"),
  };

  if (status === "success") {
    return (
      <SuccessMessage title={t("sellEquipment.successTitle")} message={t("sellEquipment.successMessage")} />
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-8">
      <HoneypotField />
      <input type="hidden" name="equipmentType" value="immobilier" />
      <input type="hidden" name="photos" value={JSON.stringify(photos)} />
      <input type="hidden" name="videoUrl" value={video ?? ""} />

      <div>
        <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-[var(--color-accent)]">
          {t("sellEquipment.sections.equipment")}
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FieldWrapper label={t("realEstate.fields.kind")}>
            <Select name="realEstateKind" defaultValue="terrain">
              {KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`realEstate.kindLabels.${kind}`)}
                </option>
              ))}
            </Select>
          </FieldWrapper>
          <FieldWrapper label={t("realEstate.fields.activity")}>
            <Select name="realEstateActivity" defaultValue="vente">
              {ACTIVITIES.map((activity) => (
                <option key={activity} value={activity}>
                  {t(`activity.${activity}`)}
                </option>
              ))}
            </Select>
          </FieldWrapper>
          <FieldWrapper label={t("realEstate.fields.title")} className="sm:col-span-2" required>
            <TextInput name="title" required placeholder={t("realEstate.explorer.titlePlaceholder")} />
          </FieldWrapper>
          <FieldWrapper label={t("forms.fields.wilaya")}>
            <Select name="wilaya" defaultValue="">
              <option value="">—</option>
              {wilayas.map((w) => (
                <option key={w.code} value={w.fr}>
                  {w.fr}
                </option>
              ))}
            </Select>
          </FieldWrapper>
          <FieldWrapper label={t("realEstate.fields.commune")}>
            <TextInput name="commune" placeholder={t("realEstate.fields.commune")} />
          </FieldWrapper>
          <FieldWrapper label={t("realEstate.fields.surface")}>
            <TextInput name="surface" placeholder="800 m²" />
          </FieldWrapper>
          <FieldWrapper label={t("forms.fields.priceWanted")}>
            <TextInput name="price" type="number" min={0} placeholder="50 000 000" />
          </FieldWrapper>
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm text-[var(--color-text)]">
          <input type="checkbox" name="priceOnRequest" value="oui" className="h-4 w-4 rounded border-[var(--color-border)]" />
          {t("realEstate.fields.priceOnRequest")}
        </label>
        <FieldWrapper label={t("forms.fields.description")} className="mt-4">
          <TextArea name="description" placeholder={t("forms.placeholders.description")} rows={4} />
        </FieldWrapper>
      </div>

      <div>
        <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-[var(--color-accent)]">
          {t("sellEquipment.sections.media")}
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FieldWrapper label={t("forms.fields.photos")}>
            <PhotoUploader value={photos} onChange={setPhotos} labels={uploaderLabels} />
          </FieldWrapper>
          <FieldWrapper label={t("forms.fields.videoUpload")}>
            <VideoUploader value={video} onChange={setVideo} labels={uploaderLabels} />
          </FieldWrapper>
        </div>
      </div>

      <div>
        <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-[var(--color-accent)]">
          {t("sellEquipment.sections.contact")}
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FieldWrapper label={t("forms.fields.name")} required>
            <TextInput name="name" required placeholder={t("forms.placeholders.name")} />
          </FieldWrapper>
          <FieldWrapper label={t("forms.fields.phone")} required>
            <TextInput name="phone" type="tel" required placeholder={t("forms.placeholders.phone")} />
          </FieldWrapper>
          <FieldWrapper label={t("forms.fields.whatsapp")}>
            <TextInput name="whatsapp" type="tel" placeholder={t("forms.placeholders.phone")} />
          </FieldWrapper>
        </div>
      </div>

      {status === "error" && <ErrorMessage message={t("forms.errors.generic")} />}

      <Button type="submit" size="lg" icon={<Send size={17} />} className="self-start">
        {status === "submitting" ? t("forms.buttons.sending") : t("forms.buttons.sendRequest")}
      </Button>
      <WhatsAppAlternative message={t("whatsappMessages.sellEquipmentRequest")} />
    </form>
  );
}
