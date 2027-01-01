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
  /** true per il comandante: alcune carte hanno un moltiplicatore dedicato */
  commander?: boolean;
}

/**
 * Override ufficiali EDHPowerLevel (estratte dal sito): fattori prezzo,
 * CMC effettivo (es. carte gratis), impact e impact del comandante.
 */
interface CardOverride {
  price?: number;
  cmc?: number;
  impact?: number;
  commanderImpact?: number;
}

const OVERRIDE_LIST: (CardOverride & { name: string })[] = [
  { name: "Vivi Ornitier", commanderImpact: 3 },
  { name: "Korvold, Fae-Cursed King", commanderImpact: 3 },
  { name: "Chulane, Teller of Tales", commanderImpact: 3 },
  { name: "Yuriko, the Tiger's Shadow", commanderImpact: 3 },
  { name: "Shirei, Shizo's Caretaker", commanderImpact: 2.5 },
  { name: "Animar, Soul of Elements", commanderImpact: 3 },
  { name: "Orvar, the All-Form", commanderImpact: 3 },
  { name: "Magda, Brazen Outlaw", commanderImpact: 3.5 },
  { name: "Tergrid, God of Fright // Tergrid's Lantern", commanderImpact: 2.5 },
  { name: "Winota, Joiner of Forces", commanderImpact: 3 },
  { name: "Kenessos, Priest of Thassa", commanderImpact: 3 },
  { name: "Kaalia of the Vast", commanderImpact: 3 },
  { name: "Sisay, Weatherlight Captain", commanderImpact: 4 },
  { name: "Urza, Lord High Artificer", commanderImpact: 3 },
  { name: "Kinnan, Bonder Prodigy", commanderImpact: 4 },
  { name: "Yedora, Grave Gardener", commanderImpact: 2 },
  { name: "Kraum, Ludevic's Opus", commanderImpact: 2 },
  { name: "Thrasios, Triton Hero", commanderImpact: 3.5 },
  { name: "Tymna the Weaver", commanderImpact: 2 },
  { name: "Vial Smasher the Fierce", commanderImpact: 2 },
  { name: "Cataclysm", impact: 1.7 },
  { name: "Jokulhaups", impact: 1.7 },
  { name: "Boom // Bust", impact: 1.7 },
  { name: "Armageddon", impact: 1.4 },
  { name: "Mystic Remora", price: 2 },
  { name: "Rest in Peace", price: 2.5 },
  { name: "The One Ring", price: 0.8 },
  { name: "Sylvan Library", price: 0.6 },
  { name: "Ragavan, Nimble Pilferer", price: 0.4 },
  { name: "Sol Ring", price: 8 },
  { name: "Fierce Guardianship", cmc: 0 },
  { name: "Deflecting Swat", cmc: 0 },
  { name: "Deadly Rollick", cmc: 0 },
  { name: "Flawless Maneuver", cmc: 0 },
  { name: "Obscuring Haze", cmc: 0 },
  { name: "Flare of Denial", cmc: 0 },
  { name: "Flare of Fortitude", cmc: 0 },
  { name: "Flare of Duplication", cmc: 0 },
  { name: "Flare of Malice", cmc: 0 },
  { name: "Flare of Cultivation", cmc: 0 },
  { name: "Endurance", cmc: 0 },
  { name: "Solitude", cmc: 0 },
  { name: "Grief", cmc: 0 },
  { name: "Subtlety", cmc: 0 },
  { name: "Fury", cmc: 0 },
  { name: "Force of Vigor", cmc: 0 },
  { name: "Force of Negation", cmc: 0 },
  { name: "Force of Despair", cmc: 0 },
  { name: "Force of Virtue", cmc: 0 },
  { name: "Force of Rage", cmc: 0 },
  { name: "Force of Will", cmc: 0 },
  { name: "Misdirection", cmc: 0 },
  { name: "Submerge", cmc: 0 },
  { name: "Snuff Out", cmc: 0 },
  { name: "Daze", cmc: 0 },
  { name: "Foil", cmc: 0 },
  { name: "Gush", cmc: 0 },
  { name: "Shriekmaw", cmc: 2 },
  { name: "Blasphemous Act", cmc: 3 },
  { name: "The Great Henge", cmc: 5 },
  { name: "Vandalblast", cmc: 3 },
  { name: "Cyclonic Rift", cmc: 5 },
  { name: "Everflowing Chalice", cmc: 2 },
  { name: "Dig Through Time", cmc: 4 },
  { name: "Temporal Trespass", cmc: 7 },
  { name: "Treasure Cruise", cmc: 3 },
  { name: "Emrakul, the Promised End", cmc: 7 },
];

const OVERRIDES: Map<string, CardOverride> = (() => {
  const map = new Map<string, CardOverride>();
  for (const { name, ...ov } of OVERRIDE_LIST) {
    const key = name.trim().toLowerCase();
    map.set(key, ov);
    const front = key.split(" // ")[0]?.trim();
    if (front && front !== key && !map.has(front)) map.set(front, ov);
  }
  return map;
})();

function overrideOf(name: string): CardOverride | undefined {
  const key = name.trim().toLowerCase();
  return OVERRIDES.get(key) ?? OVERRIDES.get(key.split(" // ")[0]?.trim() ?? "");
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

/** True per le terre base (impact fisso 2 a copia, nessun prezzo necessario). */
export function isBasicLandName(name: string): boolean {
  return BASIC_LANDS.has(name.trim().toLowerCase());
}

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
  const ov = overrideOf(card.name);
  let price = parsePrice(card.priceUsd);
  if (ov?.price !== undefined) price *= ov.price;
  if (card.reserved) price *= FACTORS.reserved;
  const priceRating = curve(price, FACTORS.priceCurve, 1 + FACTORS.favorPrice);
  const rank = card.edhrecRank;
  const popularity =
    typeof rank === "number" && rank > 0 && rank <= FACTORS.popCurve[10]
      ? curve(FACTORS.popCurve[10] - rank, FACTORS.popCurve, 1 - FACTORS.favorPrice)
      : 0;
  let impact = (priceRating + popularity) * qty;
  if (ov?.impact !== undefined) impact *= ov.impact;
  if (card.commander && ov?.commanderImpact !== undefined) impact *= ov.commanderImpact;
  if (isPowerLand(card)) impact *= FACTORS.land;
  if (isBasicLandName(card.name)) impact = 2 * qty;
  return impact;
}

/** CMC effettiva (override EDHPowerLevel inclusi, es. carte gratis a CMC 0). */
function effectiveCmc(card: PowerCardInput): number {
  const ov = overrideOf(card.name);
  return Math.max(0, Math.round(ov?.cmc ?? card.cmc ?? 0));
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
      const cmc = effectiveCmc(card);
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
