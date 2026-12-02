import { serializeDeckList } from "@/lib/decklist";
import type { CardEntry } from "@/types";

/**
 * Formati di esportazione della lista per i deck builder esterni.
 * I siti "standard" (Moxfield, Archidekt, EDH Power Level) accettano tutti la
 * stessa lista con sezioni Commander/Deck: niente set obbligatorio, quantità
 * consolidate per nome.
 */
export type ExportFormat = "moxfield" | "arena" | "edhpowerlevel" | "archidekt" | "plain" | "full";

export interface ExportFormatInfo {
  id: ExportFormat;
  label: string;
  hint: string;
  /** Istruzioni pratiche sotto l'anteprima. */
  note: string;
  /** Suffisso del file scaricato. */
  file: string;
}

export const EXPORT_FORMATS: ExportFormatInfo[] = [
  {
    id: "moxfield",
    label: "Moxfield",
    hint: "Commander + Deck",
    note: "Moxfield → Decks → New deck → Import.",
    file: "moxfield",
  },
  {
    id: "arena",
    label: "Magic Arena",
    hint: "Nome (SET) numero",
    note: "Arena → Decks → Import. Per Historic Brawl (100 carte).",
    file: "arena",
  },
  {
    id: "edhpowerlevel",
    label: "EDH Power Level",
    hint: "Commander + Deck",
    note: "Incolla nella casella Decklist e premi Analyze List.",
    file: "edh-power-level",
  },
  {
    id: "archidekt",
    label: "Archidekt",
    hint: "Commander + Deck",
    note: "Archidekt → New deck → Import.",
    file: "archidekt",
  },
  {
    id: "plain",
    label: "Testo semplice",
    hint: "1 Carta per riga",
    note: "Per MTGGoldfish, TappedOut e qualsiasi sito che accetta una lista semplice.",
    file: "testo",
  },
  {
    id: "full",
    label: "Tutte le zone",
    hint: "Stampa / MPC",
    note: "Lista completa del progetto: tutte le zone e gli MPC ID opzionali.",
    file: "decklist",
  },
];

export interface DeckExportResult {
  /** Testo pronto da incollare (vuoto se non c'è nulla da esportare). */
  text: string;
  /** Copie fisiche esportate (somma delle quantità). */
  total: number;
  /** Righe distinte dopo la consolidazione dei duplicati. */
  unique: number;
  /** Comandanti inclusi (0 se il mazzo non ne ha). */
  commanders: number;
  /** Righe Arena senza set/numero: Arena può chiedere di sceglierle. */
  missingPrint: number;
}

interface ExportLine {
  qty: number;
  name: string;
  setCode?: string;
  collectorNumber?: string;
}

function isCommanderCard(c: Pick<CardEntry, "commander" | "zone">): boolean {
  return c.commander === true || c.zone === "commander";
}

/** Somma le copie omonime: per l'import conta il nome, non la stampa. */
function consolidate(cards: CardEntry[]): ExportLine[] {
  const byName = new Map<string, ExportLine>();
  for (const c of cards) {
    const name = c.name.trim();
    if (!name || c.qty <= 0) continue;
    const key = name.toLowerCase();
    const prev = byName.get(key);
    if (prev) {
      prev.qty += c.qty;
    } else {
      byName.set(key, {
        qty: c.qty,
        name,
        setCode: c.setCode,
        collectorNumber: c.collectorNumber,
      });
    }
  }
  return [...byName.values()];
}

function plainLine(c: ExportLine): string {
  return `${c.qty} ${c.name}`;
}

/** `(SET) 123` solo quando entrambi sono validi per il parser di Arena. */
function arenaPrint(c: ExportLine): string | null {
  const set = c.setCode?.trim().toUpperCase();
  const rawNum = c.collectorNumber?.trim();
  if (!set || !rawNum) return null;
  if (!/^[A-Z0-9]{2,6}$/.test(set)) return null;
  // Arena non gradisce gli zeri iniziali sui collector puramente numerici.
  const num = /^\d+$/.test(rawNum) ? String(Number(rawNum)) : rawNum;
  // Alcuni collector hanno ★/†: Arena non li riconosce, meglio il nome nudo.
  if (!/^[0-9A-Za-z-]+$/.test(num)) return null;
  return `(${set}) ${num}`;
}

function arenaLine(c: ExportLine): string {
  const print = arenaPrint(c);
  return print ? `${c.qty} ${c.name} ${print}` : plainLine(c);
}

/** Sezioni Commander/Deck nello stile dell'export di Moxfield. */
function standardText(commanders: ExportLine[], deck: ExportLine[]): string {
  const out: string[] = [];
  if (commanders.length > 0) out.push("Commander", ...commanders.map(plainLine));
  if (deck.length > 0) {
    if (out.length > 0) out.push("");
    out.push("Deck", ...deck.map(plainLine));
  }
  return out.length > 0 ? `${out.join("\n")}\n` : "";
}

function arenaText(commanders: ExportLine[], deck: ExportLine[]): string {
  const out: string[] = [];
  if (commanders.length > 0) out.push("Commander", ...commanders.map(arenaLine));
  if (deck.length > 0) {
    if (out.length > 0) out.push("");
    out.push("Deck", ...deck.map(arenaLine));
  }
  return out.length > 0 ? `${out.join("\n")}\n` : "";
}

/**
 * Prepara il testo per un sito: SOLO main deck + comandante (side, maybe,
 * token, extra e custom restano fuori). La modalità "full" conserva invece
 * l'intero progetto, con gli MPC ID opzionali, per il flusso di stampa.
 */
export function buildDeckExport(
  deck: CardEntry[],
  format: ExportFormat,
  opts: { withMpcIds?: boolean } = {},
): DeckExportResult {
  if (format === "full") {
    const text =
      deck.length > 0
        ? serializeDeckList(
            deck.map((c) => ({
              qty: c.qty,
              name: c.name,
              zone: c.zone,
              setCode: c.setCode,
              collectorNumber: c.collectorNumber,
              mpcId: c.provider === "mpc" ? c.providerId : undefined,
            })),
            { withMpcIds: opts.withMpcIds },
          )
        : "";
    return {
      text,
      total: deck.reduce((n, c) => n + Math.max(0, c.qty), 0),
      unique: deck.length,
      commanders: deck.filter(isCommanderCard).length,
      missingPrint: 0,
    };
  }

  const playable = deck.filter((c) => c.zone === "main" || c.zone === "commander");
  const commanders = consolidate(playable.filter(isCommanderCard));
  const main = consolidate(playable.filter((c) => !isCommanderCard(c)));
  const all = [...commanders, ...main];

  let text: string;
  switch (format) {
    case "arena":
      text = arenaText(commanders, main);
      break;
    case "plain":
      text = all.length > 0 ? `${all.map(plainLine).join("\n")}\n` : "";
      break;
    default:
      text = standardText(commanders, main);
  }

  return {
    text,
    total: all.reduce((n, c) => n + c.qty, 0),
    unique: all.length,
    commanders: commanders.length,
    missingPrint:
      format === "arena" ? all.filter((c) => arenaPrint(c) === null).length : 0,
  };
}
