/**
 * Commander Brackets (WotC — aggiornamento ufficiale 14 dicembre 2026).
 *
 * Regole ufficiali usate qui:
 * - Bracket 1 Exhibition / 2 Battlecruiser: **0 Game Changer**, nessun mass
 *   land denial, niente combo a 2 carte, nessun intento di più turni extra
 *   (euristica: max 1 carta con turno extra).
 * - Bracket 3 Clash: **max 3 Game Changer**, nessuna Permanent Fast Mana,
 *   nessun mass land denial, niente combo a 2 carte, max 1 turno extra.
 * - Bracket 4 High-Power: **max 6 Game Changer** (di cui max 3 Permanent Fast
 *   Mana), nessun mass land denial; combo e turni extra ammessi.
 * - Bracket 5 Unlimited: nessun limite (include cEDH).
 *
 * Rispetto alla versione precedente: B3 vieta le fast mana; B4 ha tetti a 6/3
 * e vieta ancora il mass land denial; il vecchio B4+B5 è confluito nel nuovo
 * B5 (quindi il mass land denial e i limiti superati portano a B5).
 *
 * Bracket 1 (tema) resta una scelta dichiarata; il numero calcolato è il
 * minimo dalle carte (2–5). Anche B5 può essere scelto per intento/cEDH.
 *
 * I segnali `gameChanger` / `extraTurn` / `massLandDenial` arrivano da
 * Scryfall (`game_changer`, oracle text) e stanno in `CardMeta`.
 */

export interface BracketCardInfo {
  name: string;
  qty: number;
  gameChanger?: boolean;
  /** override esplicito: la carta è nella categoria Permanent Fast Mana */
  permanentFastMana?: boolean;
  extraTurn?: boolean;
  massLandDenial?: boolean;
}

export interface BracketNamed {
  name: string;
  qty: number;
}

export interface BracketReport {
  /** bracket minimo calcolabile dalle carte: 2, 3, 4 o 5 */
  bracket: 2 | 3 | 4 | 5;
  gameChangers: BracketNamed[];
  gcCount: number;
  /** Game Changer della categoria ufficiale «Permanent Fast Mana» */
  fastMana: BracketNamed[];
  fastManaCount: number;
  massLandDenial: BracketNamed[];
  extraTurns: BracketNamed[];
  /** spiegazione passo-passo del calcolo */
  reasons: string[];
  /** limiti del calcolo automatico */
  notes: string[];
}

/**
 * Carte che distruggono/esiliano/rimballzano le terre in massa o le tengono
 * tappate (categoria ufficiale «mass land denial»). Elenco curato: i nomi
 * sono stabili, l'oracle text copre le varianti.
 */
const MLD_NAMES: ReadonlySet<string> = new Set([
  "armageddon",
  "ravages of war",
  "ruination",
  "sunder",
  "cataclysm",
  "jokulhaups",
  "obliterate",
  "decree of annihilation",
  "global ruin",
  "impending disaster",
  "fall of the thran",
  "boom // bust",
  "apocalypse",
  "winter orb",
  "static orb",
  "rising waters",
  "back to basics",
  "blood moon",
  "magus of the moon",
  "stasis",
]);

/**
 * Categoria ufficiale «Permanent Fast Mana» dei Game Changer
 * (aggiornamento 14 dicembre 2026, 12 carte). Vanno contate a parte:
 * vietate nei Bracket 1–3, massimo 3 nel Bracket 4.
 */
export const PERMANENT_FAST_MANA_NAMES: readonly string[] = [
  "Ancient Tomb",
  "Chrome Mox",
  "Gaea's Cradle",
  "Gemstone Caverns",
  "Grim Monolith",
  "Lion's Eye Diamond",
  "Mana Vault",
  "Mishra's Workshop",
  "Mox Amber",
  "Mox Diamond",
  "Mox Opal",
  "Serra's Sanctum",
];

/** Pattern oracle che identificano negazione di massa delle terre. */
const MLD_PATTERNS: RegExp[] = [
  /destroy all lands/i,
  /destroy all creatures and lands/i,
  /exile all lands/i,
  /each player sacrifices (?:all|half|a third)[^.]*lands/i,
  /lands don't untap/i,
  /players can't untap more than one land/i,
  /nonbasic lands are (?:mountains|islands|swamps|forests|plains)/i,
  /all lands are (?:mountains|islands|swamps|forests|plains)/i,
];

/** «Take an extra turn», «takes an extra turn», «take two extra turns after this one». */
const EXTRA_TURN_RE = /\btakes? [^.]{0,24}extra turn/i;

export function normalizeCardName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’‘]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const FAST_MANA_KEYS: ReadonlySet<string> = new Set(PERMANENT_FAST_MANA_NAMES.map(normalizeCardName));

/** True se la carta è nell'elenco ufficiale Permanent Fast Mana (per nome). */
export function isPermanentFastManaCard(name: string): boolean {
  const n = normalizeCardName(name);
  if (FAST_MANA_KEYS.has(n)) return true;
  // carte doppia faccia: prova anche le singole facce
  if (n.includes(" // ")) {
    for (const face of n.split(" // ")) if (FAST_MANA_KEYS.has(face.trim())) return true;
  }
  return false;
}

export function isMassLandDenial(name: string, oracleText?: string): boolean {
  const n = normalizeCardName(name);
  if (MLD_NAMES.has(n)) return true;
  // le carte doppia faccia arrivano come "A // B": prova anche le singole facce
  if (n.includes(" // ")) {
    for (const face of n.split(" // ")) if (MLD_NAMES.has(face.trim())) return true;
  }
  return oracleText ? MLD_PATTERNS.some((re) => re.test(oracleText)) : false;
}

export function isExtraTurn(oracleText?: string): boolean {
  return oracleText ? EXTRA_TURN_RE.test(oracleText) : false;
}

function addNamed(list: BracketNamed[], name: string, qty: number): void {
  const found = list.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (found) found.qty += qty;
  else list.push({ name, qty });
}

/**
 * Calcola il bracket minimo dai segnali di mainboard (main + comandante).
 * Ordine delle regole (14/12/2026): mass land denial → B5; oltre 6 Game
 * Changer → B5; oltre 3 fast mana → B5; fast mana → B4; 4–6 GC → B4;
 * più di un turno extra → B4; 1–3 GC → B3; 0 GC → B2.
 */
export function computeBracket(cards: BracketCardInfo[]): BracketReport {
  const gameChangers: BracketNamed[] = [];
  const fastMana: BracketNamed[] = [];
  const massLandDenial: BracketNamed[] = [];
  const extraTurns: BracketNamed[] = [];

  for (const c of cards) {
    const qty = Math.max(1, Math.floor(c.qty));
    const isFastMana = isPermanentFastManaCard(c.name) || c.permanentFastMana === true;
    // Le Permanent Fast Mana sono Game Changer a tutti gli effetti: contano
    // anche se il flag Scryfall non fosse ancora allineato.
    if (c.gameChanger || isFastMana) addNamed(gameChangers, c.name, 1);
    if (isFastMana) addNamed(fastMana, c.name, 1);
    if (c.massLandDenial) addNamed(massLandDenial, c.name, qty);
    if (c.extraTurn) addNamed(extraTurns, c.name, qty);
  }
  const gcCount = gameChangers.length;
  const fastManaCount = fastMana.length;
  const extraTurnCount = extraTurns.reduce((n, x) => n + x.qty, 0);

  const reasons: string[] = [];
  let bracket: 2 | 3 | 4 | 5;

  if (massLandDenial.length > 0) {
    bracket = 5;
    reasons.push(
      `Mass land denial (${massLandDenial.map((m) => m.name).join(", ")}): vietato fino al Bracket 4 → Bracket 5.`,
    );
  } else if (gcCount > 6) {
    bracket = 5;
    reasons.push(`${gcCount} Game Changer: il Bracket 4 ne consente al massimo 6 → Bracket 5.`);
  } else if (fastManaCount > 3) {
    bracket = 5;
    reasons.push(
      `${fastManaCount} Game Changer fast mana: il Bracket 4 ne consente al massimo 3 → Bracket 5.`,
    );
  } else if (fastManaCount > 0) {
    bracket = 4;
    reasons.push(
      `${fastManaCount} Game Changer fast mana (${fastMana.map((g) => g.name).join(", ")}): vietati nel Bracket 3 → Bracket 4 (max 3).`,
    );
  } else if (gcCount >= 4) {
    bracket = 4;
    reasons.push(`${gcCount} Game Changer: il Bracket 3 ne consente al massimo 3 → Bracket 4 (max 6).`);
  } else if (extraTurnCount > 1) {
    bracket = 4;
    reasons.push(
      `Turni extra: ${extraTurnCount} (${extraTurns.map((x) => x.name).join(", ")}). Nei Bracket 1–3 va evitato l'intento di prendere più di un turno extra → Bracket 4.`,
    );
  } else if (gcCount > 0) {
    bracket = 3;
    reasons.push(`${gcCount} Game Changer (max 3, nessun fast mana) → Bracket 3.`);
  } else {
    bracket = 2;
    reasons.push("0 Game Changer (nessun fast mana, niente mass land denial) → Bracket 2.");
  }

  if (extraTurns.length > 0 && extraTurnCount <= 1) {
    reasons.push(
      `Turni extra: ${extraTurnCount} (${extraTurns.map((x) => x.name).join(", ")}). Un solo turno extra è ammesso nei Bracket 1–3; attenzione a recursion/copia.`,
    );
  }

  const notes = [
    "Bracket 1 (Exhibition) dipende dal tema; il Bracket 5 (Unlimited) include cEDH e chi lo sceglie per intento.",
    "Le combo infinite a 2 carte non sono rilevabili dai soli metadati Scryfall: vietate nei Bracket 1–3.",
    "Turni extra: più di una carta con turno extra indica il Bracket 4; un singolo effetto ricorrente/copiato resta da valutare.",
  ];

  return {
    bracket,
    gameChangers,
    gcCount,
    fastMana,
    fastManaCount,
    massLandDenial,
    extraTurns,
    reasons,
    notes,
  };
}

export const BRACKET_LABEL: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: "Exhibition",
  2: "Battlecruiser",
  3: "Clash",
  4: "High-Power",
  5: "Unlimited",
};
