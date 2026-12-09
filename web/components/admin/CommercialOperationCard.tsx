"use client";

import { useState } from "react";
import type { CommercialOperation, OperationFields, OperationKind } from "@/lib/commercialOperations";
import { AlertTriangle, Check, X } from "lucide-react";

const KIND_LABELS: Record<OperationKind, string> = {
  sell_machine: "Machine à vendre",
  buy_machine: "Machine recherchée",
  sell_part: "Pièce à vendre",
  buy_part: "Pièce recherchée",
  service: "Intervention / SAV",
  real_estate: "Bien immobilier",
  buy_real_estate: "Bien immobilier recherché",
  other: "Autre demande",
};

const KIND_STYLES: Record<OperationKind, string> = {
  sell_machine: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
  buy_machine: "bg-sky-50 text-sky-700 ring-1 ring-sky-200",
  sell_part: "bg-violet-50 text-violet-700 ring-1 ring-violet-200",
  buy_part: "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200",
  service: "bg-amber-50 text-amber-700 ring-1 ring-amber-200",
  real_estate: "bg-orange-50 text-orange-700 ring-1 ring-orange-200",
  buy_real_estate: "bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200",
  other: "bg-slate-100 text-slate-600 ring-1 ring-slate-200",
};

const FIELD_LABELS: Record<keyof OperationFields, string> = {
  brand: "Marque",
  model: "Modèle",
  partReference: "Référence pièce",
  machineType: "Type de machine",
  requestedTonnage: "Tonnage demandé",
  detectedTonnageFromPhoto: "Tonnage détecté (photo)",
  tonnage: "Tonnage retenu",
  condition: "État",
  location: "Localisation",
  quantity: "Quantité",
  price: "Prix",
  description: "Description",
  issueDescription: "Panne / problème",
  title: "Titre",
  propertyKind: "Type de bien",
  surface: "Superficie",
  activity: "Vente ou location",
};

// Champs pertinents affichés/éditables selon le type d'opération — on
// n'affiche pas une référence pièce sur une proposition "machine", etc.
const FIELDS_BY_KIND: Record<OperationKind, (keyof OperationFields)[]> = {
  sell_machine: [
    "brand",
    "model",
    "machineType",
    "requestedTonnage",
    "detectedTonnageFromPhoto",
    "tonnage",
    "condition",
    "location",
    "quantity",
    "price",
    "description",
  ],
  buy_machine: [
    "title",
    "brand",
    "model",
    "machineType",
    "requestedTonnage",
    "detectedTonnageFromPhoto",
    "tonnage",
    "condition",
    "location",
    "quantity",
    "price",
    "description",
  ],
  sell_part: ["partReference", "brand", "model", "condition", "location", "quantity", "price", "description"],
  buy_part: ["title", "partReference", "brand", "model", "location", "quantity", "price", "description"],
  service: ["machineType", "brand", "model", "location", "issueDescription", "description"],
  real_estate: ["title", "propertyKind", "activity", "surface", "location", "price", "description"],
  buy_real_estate: ["title", "propertyKind", "activity", "surface", "location", "price", "description"],
  other: ["description"],
};

const TEXTAREA_FIELDS = new Set<keyof OperationFields>(["description", "issueDescription"]);

interface Props {
  operation: CommercialOperation;
  onUpdated: (operation: CommercialOperation) => void;
}

export function CommercialOperationCard({ operation, onUpdated }: Props) {
  const [fields, setFields] = useState<OperationFields>(operation.fields);
  const [selectedPhotos, setSelectedPhotos] = useState<string[]>(operation.selectedPhotos);
  const [pending, setPending] = useState<"save" | "confirm" | "ignore" | null>(null);
  const [errors, setErrors] = useState<{ field: string; message: string }[] | null>(null);
  // Étape de confirmation explicite, distincte du clic "Confirmer et créer",
  // exigée uniquement quand un doublon potentiel a été détecté — jamais un
  // blocage : l'admin reste toujours libre de créer malgré le doublon.
  const [duplicateGate, setDuplicateGate] = useState(false);

  const dirty =
    JSON.stringify(fields) !== JSON.stringify(operation.fields) ||
    JSON.stringify(selectedPhotos) !== JSON.stringify(operation.selectedPhotos);

  function setField(key: keyof OperationFields, value: string) {
    // Cast nécessaire : `condition` est restreinte à 3 valeurs mais provient
    // ici soit d'un <select> limité à ces options, soit d'une saisie libre
    // sur un autre champ (toujours une chaîne) — jamais une valeur inventée.
    setFields((prev) => ({ ...prev, [key]: value }) as OperationFields);
  }

  function togglePhoto(url: string) {
    setSelectedPhotos((prev) => (prev.includes(url) ? prev.filter((p) => p !== url) : [...prev, url]));
  }

  async function act(action: "save" | "confirm" | "ignore", options?: { confirmDuplicate?: boolean }) {
    setPending(action);
    setErrors(null);
    try {
      const res = await fetch(`/api/admin/commercial-operations/${operation.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          fields,
          selectedPhotos,
          ...(options?.confirmDuplicate ? { confirmDuplicate: true } : {}),
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setDuplicateGate(false);
        onUpdated(json.operation as CommercialOperation);
      } else if (json.error === "duplicate_confirmation_required") {
        // Jamais un échec silencieux : on affiche l'étape de confirmation
        // explicite plutôt que de bloquer l'opération.
        setDuplicateGate(true);
      } else if (json.error === "validation_failed" || json.error === "already_decided") {
        if (json.error === "validation_failed") setErrors(json.errors);
        onUpdated(json.operation as CommercialOperation);
      }
    } finally {
      setPending(null);
    }
  }

  function handleConfirmClick() {
    if (operation.possibleDuplicate && !duplicateGate) {
      setDuplicateGate(true);
      return;
    }
    void act("confirm", { confirmDuplicate: Boolean(operation.possibleDuplicate) });
  }

  if (operation.status === "ignored") {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-dashed border-[var(--color-border)] bg-[var(--color-surface-2)]/50 p-4 text-sm text-[var(--color-text-muted)]">
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${KIND_STYLES[operation.kind]}`}>
          {KIND_LABELS[operation.kind]}
        </span>
        Ignorée
      </div>
    );
  }

  const isCreated = operation.status === "created";
  const fieldKeys = FIELDS_BY_KIND[operation.kind];

  return (
    <div className={`rounded-xl border bg-white p-4 ${isCreated ? "border-emerald-200" : "border-[var(--color-border)]"}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${KIND_STYLES[operation.kind]}`}>
            {KIND_LABELS[operation.kind]}
          </span>
          {isCreated && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
              <Check size={12} /> Créée
            </span>
          )}
        </div>
        <span className="text-xs text-[var(--color-text-muted)]">
          {operation.contactName || "Client"} · {operation.contactPhone}
        </span>
      </div>

      {operation.possibleDuplicate && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>
            Doublon possible déjà existant : <strong>{operation.possibleDuplicate.label}</strong> (
            {operation.possibleDuplicate.collection}).
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {fieldKeys.map((key) => {
          const missing = operation.missingFields.includes(key);
          return (
            <label key={key} className="flex flex-col gap-1 text-xs">
              <span className={`font-semibold ${missing ? "text-amber-600" : "text-[var(--color-text-muted)]"}`}>
                {FIELD_LABELS[key]} {missing && "· à confirmer"}
              </span>
              {key === "condition" ? (
                <select
                  value={fields.condition}
                  onChange={(e) => setField("condition", e.target.value)}
                  disabled={isCreated}
                  className="admin-input"
                >
                  <option value="non precise">Non précisé</option>
                  <option value="neuf">Neuf</option>
                  <option value="occasion">Occasion</option>
                </select>
              ) : key === "activity" ? (
                <select
                  value={fields.activity}
                  onChange={(e) => setField("activity", e.target.value)}
                  disabled={isCreated}
                  className={`admin-input ${missing ? "ring-1 ring-amber-300" : ""}`}
                >
                  <option value="non precise">À confirmer</option>
                  <option value="vente">Vente</option>
                  <option value="location">Location</option>
                </select>
              ) : TEXTAREA_FIELDS.has(key) ? (
                <textarea
                  value={fields[key]}
                  onChange={(e) => setField(key, e.target.value)}
                  disabled={isCreated}
                  rows={2}
                  className={`admin-input ${missing ? "ring-1 ring-amber-300" : ""}`}
                />
              ) : (
                <input
                  value={fields[key]}
                  onChange={(e) => setField(key, e.target.value)}
                  disabled={isCreated}
                  className={`admin-input ${missing ? "ring-1 ring-amber-300" : ""}`}
                />
              )}
            </label>
          );
        })}
      </div>

      {operation.photos.length > 0 && (
        <div className="mt-3">
          <p className="mb-1.5 text-xs font-semibold text-[var(--color-text-muted)]">
            Photos reçues dans la conversation ({selectedPhotos.length}/{operation.photos.length} sélectionnées)
          </p>
          <div className="flex flex-wrap gap-2">
            {operation.photos.map((url) => {
              const checked = selectedPhotos.includes(url);
              return (
                <button
                  key={url}
                  type="button"
                  disabled={isCreated}
                  onClick={() => togglePhoto(url)}
                  className={`relative h-16 w-16 overflow-hidden rounded-lg ring-2 transition-opacity ${
                    checked ? "ring-[var(--color-accent)]" : "opacity-50 ring-transparent"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt="" className="h-full w-full object-cover" />
                  {checked && (
                    <span className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--color-accent)] text-white">
                      <Check size={10} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {errors && errors.length > 0 && (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
          {errors.map((e) => (
            <p key={e.field}>• {e.message}</p>
          ))}
        </div>
      )}

      {!isCreated && duplicateGate && operation.possibleDuplicate && (
        <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          <p className="flex items-start gap-2 font-semibold">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            Une annonce existe déjà pour ce contact : <strong>{operation.possibleDuplicate.label}</strong> (
            {operation.possibleDuplicate.collection}).
          </p>
          <p className="mt-1.5">
            Confirmez-vous vouloir créer une nouvelle opération malgré ce doublon potentiel ? Cette action ne
            modifie pas l&apos;annonce existante.
          </p>
          <div className="mt-2.5 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setDuplicateGate(false)}
              disabled={pending !== null}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={() => act("confirm", { confirmDuplicate: true })}
              disabled={pending !== null}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              <Check size={13} /> Oui, créer malgré le doublon
            </button>
          </div>
        </div>
      )}

      {!isCreated && (
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => act("ignore")}
            disabled={pending !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-semibold text-[var(--color-text)] hover:border-red-300 hover:text-red-600 disabled:opacity-50"
          >
            <X size={13} /> Ignorer cette opération
          </button>
          <button
            type="button"
            onClick={() => act("save")}
            disabled={pending !== null || !dirty}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-semibold text-[var(--color-text)] hover:border-[var(--color-accent)] disabled:opacity-50"
          >
            Enregistrer en brouillon
          </button>
          <button
            type="button"
            onClick={handleConfirmClick}
            disabled={pending !== null}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0b58ad] disabled:opacity-50"
          >
            <Check size={13} /> Confirmer et créer
          </button>
        </div>
      )}
    </div>
  );
}
