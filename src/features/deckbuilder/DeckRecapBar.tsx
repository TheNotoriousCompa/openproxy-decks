import { CATEGORY_LABELS, CATEGORY_ORDER, categoryOf, type CardCategory } from "@/lib/cardtype";
import type { CardEntry } from "@/types";
import { CardTypeIcon } from "@/features/deckbuilder/CardTypeIcon";

const RECAP_CATEGORIES: CardCategory[] = CATEGORY_ORDER.filter(
  (c) => c !== "other" && c !== "unknown",
);

/**
 * Recap ad icone sotto il deck (stile Moxfield): copie Main Deck/Sideboard a
 * sinistra e conteggio del main per tipo carta con icona specifica.
 * Il comandante rientra nel Main e nel conteggio del suo tipo.
 */
export function DeckRecapBar({
  deck,
  typeOf,
}: {
  deck: CardEntry[];
  typeOf: (c: CardEntry) => string | undefined;
}): JSX.Element {
  const counts = new Map<CardCategory, number>();
  let mainCopies = 0;
  let sideCopies = 0;
  let otherCopies = 0;
  for (const c of deck) {
    const qty = Math.max(0, c.qty);
    if (c.zone === "side") {
      sideCopies += qty;
      continue;
    }
    if (c.zone !== "main" && c.zone !== "commander") continue;
    mainCopies += qty;
    const cat = categoryOf(typeOf(c));
    if (cat === "other" || cat === "unknown") otherCopies += qty;
    else counts.set(cat, (counts.get(cat) ?? 0) + qty);
  }

  return (
    <div
      className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t thin-border panel px-4 py-2 text-[11px] text-neutral-400"
      data-testid="db-recap"
      aria-label="Riepilogo mazzo per tipo"
    >
      <p className="flex items-center gap-1.5 whitespace-nowrap">
        <b className="font-semibold tabular-nums text-neutral-100">{mainCopies}</b> Main Deck
        <span className="text-neutral-700" aria-hidden="true">
          /
        </span>
        <b className="font-semibold tabular-nums text-neutral-100">{sideCopies}</b> Sideboard
      </p>
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {RECAP_CATEGORIES.map((cat) => {
          const n = counts.get(cat) ?? 0;
          return (
            <li
              key={cat}
              className="flex items-center gap-1.5"
              title={`${CATEGORY_LABELS[cat]}: ${n} ${n === 1 ? "copia" : "copie"}`}
              data-testid={`db-recap-${cat}`}
            >
              <CardTypeIcon type={cat} className="h-3.5 w-3.5 text-neutral-400" />
              <span className="tabular-nums text-neutral-300">{n}</span>
            </li>
          );
        })}
        {otherCopies > 0 && (
          <li
            className="flex items-center gap-1.5"
            title={`Altre carte: ${otherCopies} ${otherCopies === 1 ? "copia" : "copie"}`}
            data-testid="db-recap-other"
          >
            <CardTypeIcon type="other" className="h-3.5 w-3.5 text-neutral-400" />
            <span className="tabular-nums text-neutral-300">{otherCopies}</span>
          </li>
        )}
      </ul>
    </div>
  );
}
