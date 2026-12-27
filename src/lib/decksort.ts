import { categoryOf } from "@/lib/cardtype";
import type { CardEntry, DeckSort } from "@/types";

/** Ordinamenti selezionabili nella lista del DeckBuilder. */
export const DECK_SORT_OPTIONS: { id: DeckSort; label: string }[] = [
  { id: "order", label: "Inserimento" },
  { id: "colorCmc", label: "Colore + mana value" },
  { id: "name", label: "Nome" },
  { id: "qty", label: "Quantità" },
];

/** Sottoinsieme di CardMeta necessario per l'ordinamento. */
export interface SortMeta {
  colors?: string[];
  colorIdentity?: string[];
  cmc?: number;
  typeLine?: string;
}

export type SortMetaLookup = (card: CardEntry) => SortMeta | undefined;

const COLOR_ORDER = ["W", "U", "B", "R", "G"] as const;
const COLOR_RANK = new Map<string, number>(COLOR_ORDER.map((c, i) => [c, i]));

/** Rimuove i colori non WUBRG e li ordina W→U→B→R→G. */
function colorsOf(meta: SortMeta | undefined): string[] {
  const raw = meta?.colors ?? meta?.colorIdentity ?? [];
  return COLOR_ORDER.filter((c) => raw.includes(c));
}

/**
 * Gruppo di colore: 0 W, 1 U, 2 B, 3 R, 4 G, 5 multicolore, 6 incolore, 7 terre.
 * Le terre vanno sempre in fondo (come i deck builder classici).
 */
function colorGroup(meta: SortMeta | undefined): number {
  if (meta?.typeLine && categoryOf(meta.typeLine) === "lands") return 7;
  const colors = colorsOf(meta);
  if (colors.length === 0) return 6;
  if (colors.length > 1) return 5;
  return COLOR_RANK.get(colors[0] as string) ?? 6;
}

function numOrInf(v: number | undefined): number {
  return typeof v === "number" && Number.isFinite(v) ? v : Number.POSITIVE_INFINITY;
}

/**
 * Comparatore unico per lista e stampa.
 * - order: sortOrder (inserimento)
 * - name / qty: come nella UI
 * - colorCmc: W → U → B → R → G → multicolore → incolori → terre, poi MV crescente
 */
export function compareDeckCards(
  sort: DeckSort,
  metaOf?: SortMetaLookup,
): (a: CardEntry, b: CardEntry) => number {
  if (sort === "name") {
    return (a, b) => a.name.localeCompare(b.name) || a.sortOrder - b.sortOrder;
  }
  if (sort === "qty") {
    return (a, b) => b.qty - a.qty || a.name.localeCompare(b.name) || a.sortOrder - b.sortOrder;
  }
  if (sort === "colorCmc") {
    return (a, b) => {
      const ma = metaOf?.(a);
      const mb = metaOf?.(b);
      const ga = colorGroup(ma);
      const gb = colorGroup(mb);
      if (ga !== gb) return ga - gb;
      if (ga === 7) {
        // terre: in fondo, ordinate per nome
        return a.name.localeCompare(b.name) || a.sortOrder - b.sortOrder;
      }
      if (ga === 5) {
        const ca = colorsOf(ma).join("");
        const cb = colorsOf(mb).join("");
        if (ca !== cb) return ca.localeCompare(cb);
      }
      const va = numOrInf(ma?.cmc);
      const vb = numOrInf(mb?.cmc);
      if (va !== vb) return va - vb;
      return a.name.localeCompare(b.name) || a.sortOrder - b.sortOrder;
    };
  }
  return (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
}

/** Copia ordinata delle carte (non muta l'array originale). */
export function sortDeckEntries<T extends CardEntry>(
  cards: readonly T[],
  sort: DeckSort,
  metaOf?: SortMetaLookup,
): T[] {
  return [...cards].sort(compareDeckCards(sort, metaOf));
}
