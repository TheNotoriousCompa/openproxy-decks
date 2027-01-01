import { useMemo } from "react";
import { categoryOf } from "@/lib/cardtype";
import { findMeta, useCardMeta } from "@/hooks/useCardTypes";
import { useCheapestPrices } from "@/hooks/useCheapestPrices";
import { cheapestUsdFor } from "@/services/cheapestPrices";
import { computeBracket, BRACKET_LABEL, type BracketReport } from "@/lib/bracket";
import { computeEdhPowerLevel, type PowerCardInput } from "@/lib/edhpowerlevel";
import type { CardEntry } from "@/types";

const COLORS = ["W", "U", "B", "R", "G"] as const;
const COLOR_DOT: Record<string, string> = {
  W: "bg-[#cfc9a8]",
  U: "bg-[#2b5fa1]",
  B: "bg-[#2b2b2b] thin-border",
  R: "bg-[#a13a2a]",
  G: "bg-[#3a7a4a]",
};

/** Riga di sintesi: una frase, niente ripetizioni del titolo (regole 14/12/2026). */
function bracketSummary(b: BracketReport): string {
  if (b.massLandDenial.length > 0) return "Mass land denial incluso: vietato fino al Bracket 4 → Bracket 5.";
  if (b.gcCount > 6) return `${b.gcCount} Game Changer: oltre i 6 del Bracket 4 → Bracket 5.`;
  if (b.fastManaCount > 3) return `${b.fastManaCount} Game Changer fast mana: oltre i 3 del Bracket 4 → Bracket 5.`;
  if (b.fastManaCount > 0) return `${b.fastManaCount} Game Changer fast mana: vietati nel Bracket 3 → Bracket 4.`;
  if (b.gcCount >= 4) return `${b.gcCount} Game Changer: oltre il limite di 3 del Bracket 3 → Bracket 4 (max 6).`;
  const extra = b.extraTurns.reduce((n, x) => n + x.qty, 0);
  if (extra > 1) return `Turni extra (${extra}): vietato più di un turno extra nei Bracket 1–3 → Bracket 4.`;
  if (b.gcCount > 0) return `${b.gcCount} Game Changer: entro i 3 consentiti dal Bracket 3.`;
  return "Nessuna Game Changer: il Bracket 2 non ne consente.";
}

/**
 * Statistiche del deck in una barra a tutta larghezza sotto il workspace:
 * curva di mana, colori, terre/prezzo e bracket Commander, divisi in colonne
 * compatte senza box annidati.
 */
export function DeckStats({ deck, showBracket = true }: { deck: CardEntry[]; showBracket?: boolean }): JSX.Element {
  const { meta, loaded, total } = useCardMeta(
    deck.map((c) => ({ name: c.name, provider: c.provider, providerId: c.providerId, setCode: c.setCode })),
  );

  const stats = useMemo(() => {
    const curve = new Array<number>(8).fill(0);
    const colors: Record<string, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
    let multi = 0;
    let colorless = 0;
    let lands = 0;
    let nonLands = 0;
    let cmcSum = 0;
    let price = 0;
    let priced = 0;
    let resolved = 0;
    for (const c of deck) {
      const m = findMeta(meta, c);
      if (!m) continue;
      resolved += 1;
      const usd = m.priceUsd !== undefined ? Number.parseFloat(m.priceUsd) : NaN;
      if (Number.isFinite(usd)) {
        price += (usd as number) * c.qty;
        priced += 1;
      }
      const id = m.colorIdentity ?? [];
      if (id.length === 0) colorless += c.qty;
      else {
        if (id.length > 1) multi += c.qty;
        for (const col of id) {
          if (col in colors) colors[col] = (colors[col] ?? 0) + c.qty;
        }
      }
      const cat = categoryOf(m.typeLine);
      if (cat === "lands") {
        lands += c.qty;
        continue;
      }
      nonLands += c.qty;
      if (typeof m.cmc === "number") {
        const b = Math.min(7, Math.max(0, Math.floor(m.cmc)));
        curve[b] = (curve[b] ?? 0) + c.qty;
        cmcSum += m.cmc * c.qty;
      }
    }
    return { curve, colors, multi, colorless, lands, nonLands, cmcSum, price, priced, resolved };
  }, [deck, meta]);

  const bracket = useMemo(
    () =>
      computeBracket(
        deck
          .filter((c) => c.zone === "main" || c.zone === "commander")
          .map((c) => {
            const m = findMeta(meta, c);
            return {
              name: c.name,
              qty: c.qty,
              gameChanger: m?.gameChanger,
              extraTurn: m?.extraTurn,
              massLandDenial: m?.massLandDenial,
            };
          }),
      ),
    [deck, meta],
  );

  const mainCards = useMemo(
    () => deck.filter((c) => c.zone === "main" || c.zone === "commander"),
    [deck],
  );
  const { pending: pricesPending, version: pricesVersion } = useCheapestPrices(
    useMemo(() => mainCards.map((c) => c.name), [mainCards]),
  );
  /** Stima EDHPowerLevel sulla mainboard (main + comandante). */
  const edh = useMemo(() => {
    const inputs: PowerCardInput[] = [];
    let coveredCopies = 0;
    let totalCopies = 0;
    for (const c of mainCards) {
      const qty = Math.max(1, Math.floor(c.qty));
      totalCopies += qty;
      const m = findMeta(meta, c);
      if (!m) continue;
      coveredCopies += qty;
      // Prezzo minimo tra tutte le stampe (come EDHPowerLevel), fallback sulla stampa scelta.
      const cheap = cheapestUsdFor(c.name);
      inputs.push({
        name: c.name,
        qty,
        typeLine: m.typeLine,
        layout: m.layout,
        cmc: m.cmc,
        priceUsd: cheap !== undefined ? String(cheap) : m.priceUsd,
        edhrecRank: m.edhrecRank,
        reserved: m.reserved,
        commander: c.zone === "commander" || c.commander === true,
      });
    }
    return { report: computeEdhPowerLevel(inputs), coveredCopies, totalCopies };
    // pricesVersion: ricalcola quando arrivano i prezzi minimi
  }, [mainCards, meta, pricesVersion]);

  const maxCurve = Math.max(1, ...stats.curve);
  const avg = stats.nonLands > 0 ? stats.cmcSum / stats.nonLands : 0;

  return (
    <section className="panel px-4 py-3" data-testid="deck-stats" aria-label="Statistiche mazzo">
      <div
        className={`grid gap-x-6 gap-y-4 ${
          showBracket
            ? "xl:grid-cols-[minmax(200px,0.95fr)_minmax(185px,0.8fr)_minmax(215px,0.95fr)_minmax(270px,1.2fr)]"
            : "xl:grid-cols-[minmax(200px,1fr)_minmax(185px,0.85fr)_minmax(215px,1fr)]"
        }`}
      >
        {/* Curva di mana */}
        <div className="min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-neutral-400">
              Statistiche
            </h3>
            <span className="text-[11px] text-neutral-400" data-testid="deck-stats-summary">
              {loaded < total ? (
                <span data-testid="deck-stats-progress">
                  {loaded}/{total}…
                </span>
              ) : (
                <>
                  {stats.lands} terre · CMC medio {avg.toFixed(1)}
                </>
              )}
            </span>
          </div>
          <div className="mt-2">
            <div className="flex h-12 items-end gap-1" role="img" aria-label={`Curva di mana, picco ${maxCurve}`}>
              {stats.curve.map((n, i) => (
                <div key={i} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-0.5">
                  <span className="h-3 text-[9px] tabular-nums leading-none text-neutral-400">
                    {n > 0 ? n : ""}
                  </span>
                  <div
                    className="w-full rounded-t bg-neutral-200"
                    style={{ height: `${Math.max(n > 0 ? 4 : 0, (n / maxCurve) * 100)}%` }}
                    title={`${i === 7 ? "7+" : i}: ${n}`}
                    data-testid={`curve-${i}`}
                  />
                </div>
              ))}
            </div>
            <div className="mt-1 grid grid-cols-8 text-center text-[10px] tabular-nums text-neutral-500">
              {["0", "1", "2", "3", "4", "5", "6", "7+"].map((n) => (
                <span key={n}>{n}</span>
              ))}
            </div>
          </div>
        </div>

        {/* Colori, terre/altre, prezzo */}
        <div className="flex min-w-0 flex-col justify-between gap-3 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {COLORS.map((c) => (
              <span key={c} className="flex items-center gap-1" title={c}>
                <span className={`h-2.5 w-2.5 rounded-full ${COLOR_DOT[c] ?? ""}`} />
                <b className="font-semibold text-neutral-100">{stats.colors[c] ?? 0}</b>
              </span>
            ))}
            <span className="text-neutral-400">
              Multi <b className="font-semibold text-neutral-100">{stats.multi}</b>
            </span>
            <span className="text-neutral-400">
              Incolori <b className="font-semibold text-neutral-100">{stats.colorless}</b>
            </span>
          </div>
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-neutral-400">
            <span>
              Terre <b className="font-semibold text-neutral-100">{stats.lands}</b> · Altre{" "}
              <b className="font-semibold text-neutral-100">{stats.nonLands}</b>
            </span>
            <span>
              <b className="font-semibold text-neutral-100">${stats.price.toFixed(2)}</b>{" "}
              <span className="text-neutral-500">
                ({stats.priced}/{stats.resolved} voci)
              </span>
            </span>
          </div>
        </div>

        {/* Stima EDHPowerLevel (prezzo + popolarità EDHREC + efficienza) */}
        <div className="min-w-0" data-testid="deck-edhpl">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-neutral-400">
              EDH Power Level
            </h3>
            <span className="text-[10px] text-neutral-500">stima</span>
          </div>
          {edh.report ? (
            <>
              <div className="mt-1 flex items-baseline gap-2">
                <span
                  className="text-xl font-bold leading-none text-neutral-100"
                  data-testid="edhpl-power"
                  title="EDHPowerLevel: prezzo, popolarità EDHREC e curva di mana"
                >
                  {edh.report.powerLevel >= 10 ? "10+" : edh.report.powerLevel.toFixed(2)}
                </span>
                <span className="text-[11px] text-neutral-400">/ 10</span>
                <span className="ml-auto text-[11px] text-neutral-400" data-testid="edhpl-score">
                  Score <b className="font-semibold text-neutral-100">{Math.round(edh.report.score)}</b>/1000
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-x-2 gap-y-1 text-[11px]">
                <span className="text-neutral-400" title="Mana necessario per oltre il 65% dell'Impact non-terra">
                  Tipping <b className="font-semibold text-neutral-100">{edh.report.tippingPoint}</b>
                </span>
                <span className="text-neutral-400" title="Efficienza da CMC medio e Tipping Point">
                  Effic. <b className="font-semibold text-neutral-100">{edh.report.efficiency.toFixed(2)}</b>
                </span>
                <span className="text-neutral-400" title="Somma Impact (prezzo + popolarità EDHREC)">
                  Impact <b className="font-semibold text-neutral-100">{edh.report.impact.toFixed(0)}</b>
                </span>
              </div>
              <p className="mt-1.5 text-[10px] leading-4 text-neutral-500">
                {edh.coveredCopies < edh.totalCopies
                  ? `Stima su ${edh.coveredCopies}/${edh.totalCopies} copie main · dati in caricamento`
                  : pricesPending > 0
                    ? "Prezzo minimo tra le stampe in aggiornamento…"
                    : `Prezzo minimo + popolarità EDHREC + efficienza · ${edh.report.lands} terre / ${edh.report.nonLands} altre`}
              </p>
            </>
          ) : (
            <p className="mt-2 text-[11px] leading-4 text-neutral-500">
              {edh.totalCopies === 0
                ? "Aggiungi carte alla main per il calcolo."
                : edh.coveredCopies < edh.totalCopies
                  ? `Calcolo… ${edh.coveredCopies}/${edh.totalCopies} copie`
                  : "Dati insufficienti per il calcolo."}
            </p>
          )}
        </div>

        {/* Bracket Commander */}
        {showBracket && (
          <div
            className="min-w-0"
            data-testid="deck-bracket"
            title={[...bracket.reasons, ...bracket.notes].join(" ")}
          >
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[13px] font-semibold text-neutral-100">
                Bracket {bracket.bracket} · {BRACKET_LABEL[bracket.bracket]}
              </p>
              <span className="shrink-0 text-[11px] text-neutral-400">
                {bracket.gcCount} Game Changer
                {bracket.fastManaCount > 0 ? ` · ${bracket.fastManaCount} fast mana` : ""}
              </span>
            </div>
            <div
              className="mt-2 flex gap-1"
              role="img"
              aria-label={`Posizione calcolata: bracket ${bracket.bracket} di 5`}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <span
                  key={n}
                  className={`h-1 flex-1 rounded-full ${n === bracket.bracket ? "bg-neutral-100" : "bg-neutral-800"}`}
                />
              ))}
            </div>
            <div className="mt-1 grid grid-cols-5 text-center text-[10px] tabular-nums">
              {[1, 2, 3, 4, 5].map((n) => (
                <span
                  key={n}
                  className={n === bracket.bracket ? "font-semibold text-neutral-200" : "text-neutral-500"}
                >
                  {n}
                </span>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] leading-4 text-neutral-300" data-testid="deck-bracket-summary">
              {bracketSummary(bracket)}
            </p>
            {bracket.gameChangers.length > 0 && (
              <p className="mt-1 text-[11px] leading-4 text-neutral-400">
                <span className="text-neutral-500">Game Changer </span>
                {bracket.gameChangers.map((g) => g.name).join(", ")}
              </p>
            )}
            {bracket.fastMana.length > 0 && (
              <p className="mt-1 text-[11px] leading-4 text-neutral-400">
                <span className="text-neutral-500">Fast mana </span>
                {bracket.fastMana.map((g) => g.name).join(", ")}
              </p>
            )}
            {bracket.massLandDenial.length > 0 && (
              <p className="mt-1 text-[11px] leading-4 text-neutral-400">
                <span className="text-neutral-500">Mass land denial </span>
                {bracket.massLandDenial.map((g) => g.name).join(", ")}
              </p>
            )}
            {bracket.extraTurns.length > 0 && (
              <p className="mt-1 text-[11px] leading-4 text-neutral-400">
                <span className="text-neutral-500">Turni extra </span>
                {bracket.extraTurns.map((g) => g.name).join(", ")}
              </p>
            )}
            <p className="mt-1.5 text-[10px] leading-4 text-neutral-500">
              Mainboard (main + comandante) · B1/B5 dipendono anche dall'intento · combo a 2 carte non rilevabili.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
