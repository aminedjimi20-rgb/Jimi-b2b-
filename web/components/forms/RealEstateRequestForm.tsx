"use client";

import { useTranslations } from "next-intl";
import { useLeadForm } from "./useLeadForm";
import { FieldWrapper, TextInput, TextArea, Select } from "./fields";
import { SuccessMessage, ErrorMessage, HoneypotField } from "./FormStatusMessages";
import { WhatsAppAlternative } from "./WhatsAppAlternative";
import { Button } from "@/components/ui/Button";
import { wilayas } from "@/lib/wilayas";
import type { RealEstateKind, RealEstateActivity } from "@/lib/realEstateStore";
import { Send } from "lucide-react";

const KINDS: RealEstateKind[] = ["terrain", "usine", "hangar", "local", "atelier", "autre"];
const ACTIVITIES: RealEstateActivity[] = ["vente", "location"];

/** Formulaire public "Rechercher un bien immobilier industriel" — crée un
 *  lead type "buy" avec equipmentType="immobilier" (voir LeadsTab.tsx, qui le
 *  convertit en annonce "Recherché" publiée automatiquement sur /recherches
 *  à l'acceptation, catégorie "immobilier"). */
export function RealEstateRequestForm() {
  const t = useTranslations();
  const { status, submit } = useLeadForm("buy");

  if (status === "success") {
    return <SuccessMessage title={t("acheterHub.successTitle")} message={t("acheterHub.successMessage")} />;
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-8">
      <HoneypotField />
      <input type="hidden" name="equipmentType" value="immobilier" />

      <div>
        <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-[var(--color-accent)]">
          {t("acheterHub.sections.need")}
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
          <FieldWrapper label={t("realEstate.fields.surface")}>
            <TextInput name="surface" placeholder="800 m²" />
          </FieldWrapper>
          <FieldWrapper label={t("forms.fields.budget")}>
            <TextInput name="budget" type="number" min={0} placeholder="50 000 000" />
          </FieldWrapper>
          <FieldWrapper label={t("forms.fields.wilaya")} className="sm:col-span-2">
            <Select name="wilaya" defaultValue="">
              <option value="">—</option>
              {wilayas.map((w) => (
                <option key={w.code} value={w.fr}>
                  {w.fr}
                </option>
              ))}
            </Select>
          </FieldWrapper>
        </div>
        <FieldWrapper label={t("forms.fields.description")} className="mt-4">
          <TextArea name="description" placeholder={t("forms.placeholders.description")} rows={4} />
        </FieldWrapper>
      </div>

      <div>
        <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-[var(--color-accent)]">
          {t("acheterHub.sections.contact")}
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
        {status === "submitting" ? t("forms.buttons.sending") : t("cta.sendMyRequest")}
      </Button>
      <WhatsAppAlternative message={t("whatsappMessages.buyRequest")} />
    </form>
  );
}
