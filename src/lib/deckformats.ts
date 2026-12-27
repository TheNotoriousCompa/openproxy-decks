import type { DeckFormat, DeckSort, ProjectKind, ProjectManifest } from "@/types";

export interface DeckFormatOption {
  id: DeckFormat;
  label: string;
  mainTarget?: number;
  sideTarget?: number;
  /** testo breve per il tooltip del badge */
  hint: string;
}

/** Formati selezionabili alla creazione del progetto (stile Moxfield). */
export const DECK_FORMATS: DeckFormatOption[] = [
  { id: "commander", label: "Commander", mainTarget: 100, hint: "100 carte · comandante · bracket EDHREC" },
  { id: "standard", label: "Standard", mainTarget: 60, sideTarget: 15, hint: "60 carte · side 15" },
  { id: "pioneer", label: "Pioneer", mainTarget: 60, sideTarget: 15, hint: "60 carte · side 15" },
  { id: "modern", label: "Modern", mainTarget: 60, sideTarget: 15, hint: "60 carte · side 15" },
  { id: "legacy", label: "Legacy", mainTarget: 60, sideTarget: 15, hint: "60 carte · side 15" },
  { id: "vintage", label: "Vintage", mainTarget: 60, sideTarget: 15, hint: "60 carte · side 15" },
  { id: "pauper", label: "Pauper", mainTarget: 60, sideTarget: 15, hint: "60 carte · side 15" },
  { id: "other", label: "Altro", hint: "lista libera senza vincoli di formato" },
];

export const DEFAULT_DECK_FORMAT: DeckFormat = "commander";

export interface DeckProfile {
  kind: ProjectKind;
  format: DeckFormat;
  /** etichetta mostrata nel DeckBuilder */
  label: string;
  /** tooltip del badge */
  hint: string;
  /** true solo per i mazzi Commander (comandante, bracket, EDHREC) */
  commanderEnabled: boolean;
  /** ordinamento di default quando il manifest non ne ha uno salvato */
  sortDefault: DeckSort;
}

function formatOption(format: DeckFormat): DeckFormatOption {
  return DECK_FORMATS.find((f) => f.id === format) ?? DECK_FORMATS[DECK_FORMATS.length - 1]!;
}

export function projectKindOf(manifest: Pick<ProjectManifest, "kind"> | null | undefined): ProjectKind {
  return manifest?.kind === "upgrade" ? "upgrade" : "deck";
}

export function formatOf(manifest: Pick<ProjectManifest, "kind" | "format"> | null | undefined): DeckFormat {
  if (projectKindOf(manifest) === "upgrade") return "other";
  const f = manifest?.format;
  return DECK_FORMATS.some((x) => x.id === f) ? (f as DeckFormat) : DEFAULT_DECK_FORMAT;
}

/** Profilo derivato dal manifest; i progetti storici (senza campi) sono Commander. */
export function profileOfManifest(
  manifest: Pick<ProjectManifest, "kind" | "format"> | null | undefined,
): DeckProfile {
  const kind = projectKindOf(manifest);
  if (kind === "upgrade") {
    return {
      kind,
      format: "other",
      label: "Lista",
      hint: "Lista autonoma (upgrade, carte extra…) · ordinata per Colore + mana value",
      commanderEnabled: false,
      sortDefault: "colorCmc",
    };
  }
  const format = formatOf(manifest);
  const opt = formatOption(format);
  return {
    kind,
    format,
    label: opt.label,
    hint: opt.hint,
    commanderEnabled: format === "commander",
    sortDefault: "order",
  };
}

/** Ordinamento da usare per un manifest: salvato, oppure default del profilo. */
export function sortOfManifest(
  manifest: Pick<ProjectManifest, "sortBy" | "kind" | "format"> | null | undefined,
): DeckSort {
  const saved = manifest?.sortBy;
  if (saved === "order" || saved === "name" || saved === "qty" || saved === "colorCmc") return saved;
  return profileOfManifest(manifest).sortDefault;
}
