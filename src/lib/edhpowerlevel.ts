/**
 * Stima di power level stile EDHPowerLevel.com (metodologia pubblica).
 *
 * Usa i dati live disponibili a Scryfall per ogni carta:
 * - prezzo USD (curva sul prezzo, tappata a $100; Reserved List ×0.2)
 * - ranking EDHREC (curva sulla popolarità, 1..27000)
 * - tipo/CMC: terre e MDFC pesano meno (×0.6) e non contano nel CMC medio;
 *   le terre base valgono un impact fisso di 2.
 *
 * Impact carta = (ratingPrezzo + ratingPopolarità) × quantità (scala ~0–20).
 * Tipping Point = CMC in cui si supera il 65% dell'Impact non-terra.
 * Efficiency = curva lineare tra CMC medio e Tipping Point (1.75–6 mana).
 * Score = Impact totale × fattore efficienza (0.65–1.10).
 * Power Level 1–10 = curva piecewise sullo Score (0..1000).
 *
 * È una stima: gli override curati carta-per-carta del sito non sono inclusi.
 */

export interface PowerCardInput {
  name: string;
  qty: number;
  typeLine?: string;
  layout?: string;
  cmc?: number;
  priceUsd?: string;
  edhrecRank?: number;
  reserved?: boolean;
}

export interface EdhPowerReport {
  /** 1–10 (può superare 10: la UI mostra 10+) */
  powerLevel: number;
  /** 0–1000 */
  score: number;
  /** impact totale del mazzo */
  impact: number;
  /** 0–10 (può superare 10) */
  efficiency: number;
  /** CMC intero del tipping point */
  tippingPoint: number;
  /** CMC medio delle non-terre */
  averageCmc: number;
  lands: number;
  nonLands: number;
  copies: number;
}

const FACTORS = {
  land: 0.6,
  reserved: 0.2,
  favorPrice: 0.25,
  powerCurve: [0, 250, 320, 350, 380, 420, 470, 560, 760, 890, 1000],
  popCurve: [0, 8500, 13600, 17100, 19800, 21900, 23700, 25300, 26200, 26700, 27000],
  priceCurve: [0, 0.5, 1.5, 3.5, 6, 10, 15, 25, 40, 65, 100],
  cmcFloor: 1.75,
  cmcCeiling: 6,
  efficiencyLimits: [0.65, 1.1],
} as const;

const BASIC_LANDS: ReadonlySet<string> = new Set([
  "mountain",
  "forest",
  "island",
  "swamp",
  "plains",
  "wastes",
  "snow-covered mountain",
  "snow-covered forest",
  "snow-covered island",
  "snow-covered swamp",
  "snow-covered plains",
  "snow-covered wastes",
]);

/**
 * Interpolazione piecewise lineare sulle curve EDHPowerLevel.
 * `mult` scala gli stop (es. favorPrice 0.25 → curva prezzo ×1.25, popolarità ×0.75).
 */
function curve(value: number, stops: readonly number[], mult = 1): number {
  if (!Number.isFinite(value) || value <= stops[0]!) return 0;
  const last = stops.length - 1;
  const max = stops[last]!;
  if (value >= max) return last * mult;
  for (let i = 0; i < last; i++) {
    const lo = stops[i]!;
    const hi = stops[i + 1]!;
    if (value >= lo && value < hi) {
      return i * mult + (value - lo) / (hi - lo);
    }
  }
  return last * mult;
}

/** True per terre e MDFC (come EDHPowerLevel: metà terra, CMC 0). */
export function isPowerLand(card: Pick<PowerCardInput, "name" | "typeLine" | "layout">): boolean {
  if (card.layout === "modal_dfc") return true;
  const front = (card.typeLine ?? "").split(" // ")[0]?.split(" — ")[0] ?? "";
  return front.includes("Land");
}

function parsePrice(priceUsd?: string): number {
  if (!priceUsd) return 0;
  const n = Number.parseFloat(priceUsd);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Impact di una singola voce (quantità incluse), stessa scala 0–20 per carta. */
export function edhCardImpact(card: PowerCardInput): number {
  const qty = Math.max(1, Math.floor(card.qty));
  let price = parsePrice(card.priceUsd);
  if (card.reserved) price *= FACTORS.reserved;
  const priceRating = curve(price, FACTORS.priceCurve, 1 + FACTORS.favorPrice);
  const rank = card.edhrecRank;
  const popularity =
    typeof rank === "number" && rank > 0 && rank <= FACTORS.popCurve[10]
      ? curve(FACTORS.popCurve[10] - rank, FACTORS.popCurve, 1 - FACTORS.favorPrice)
      : 0;
  let impact = (priceRating + popularity) * qty;
  if (isPowerLand(card)) impact *= FACTORS.land;
  if (BASIC_LANDS.has(card.name.trim().toLowerCase())) impact = 2 * qty;
  return impact;
}

/** Calcola le metriche EDHPowerLevel (stima) su un insieme di carte. */
export function computeEdhPowerLevel(cards: PowerCardInput[]): EdhPowerReport | null {
  let lands = 0;
  let nonLands = 0;
  let cmcSum = 0;
  let totalImpact = 0;
  let nonLandImpact = 0;
  let copies = 0;
  const cmcImpact: number[] = [];

  for (const card of cards) {
    const qty = Math.max(1, Math.floor(card.qty));
    copies += qty;
    const impact = edhCardImpact({ ...card, qty });
    totalImpact += impact;
    if (isPowerLand(card)) {
      lands += qty;
    } else {
      nonLands += qty;
      nonLandImpact += impact;
      const cmc = Math.max(0, Math.round(card.cmc ?? 0));
      cmcSum += cmc * qty;
      cmcImpact[cmc] = (cmcImpact[cmc] ?? 0) + impact;
    }
  }
  if (nonLands === 0) return null;

  const averageCmc = Number((cmcSum / nonLands).toFixed(2));
  // Tipping point: primo CMC in cui l'impact cumulato supera il 65% del non-terra.
  let tippingPoint = 0;
  let acc = 0;
  for (let i = 0; i < cmcImpact.length; i++) {
    acc += cmcImpact[i] ?? 0;
    if (acc > nonLandImpact * 0.65) {
      tippingPoint = i;
      break;
    }
  }
  const g = (averageCmc + tippingPoint) / 2;
  const efficiencyRaw = (FACTORS.cmcCeiling - g) / (FACTORS.cmcCeiling - FACTORS.cmcFloor);
  const efficiency = efficiencyRaw * 10;
  const factor =
    FACTORS.efficiencyLimits[0] +
    (FACTORS.efficiencyLimits[1] - FACTORS.efficiencyLimits[0]) * efficiencyRaw;
  const score = totalImpact * factor;
  const powerLevel = curve(score, FACTORS.powerCurve);

  return {
    powerLevel,
    score,
    impact: totalImpact,
    efficiency,
    tippingPoint,
    averageCmc,
    lands,
    nonLands,
    copies,
  };
}
