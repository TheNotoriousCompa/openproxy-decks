import { findCardByName, scryfallProvider } from "@/services/providers";
import { frontFaceName } from "@/services/cardfinder";
import { scryfallFetch } from "@/services/scryfallHttp";
import { searchMpcPrintsBatch } from "@/services/mpc";
import { langAttempts } from "@/lib/cardLang";
import type { CardEntry, CardLang, PrintOption } from "@/types";

/** Nomi del drive MPCFill preferito per le stampe (match case-insensitive). */
export const PSILOSX_SOURCE_NAMES = ["PsilosX", "PsiloX"];

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Tra le stampe PsilosX sceglie quella del set della voce (se esiste), poi DPI più alto. */
export function pickPreferredPsilosX(options: PrintOption[], setCode?: string): PrintOption | undefined {
  if (options.length === 0) return undefined;
  const sorted = [...options].sort((a, b) => (b.dpi ?? 0) - (a.dpi ?? 0));
  const code = (setCode ?? "").trim();
  if (code) {
    const re = new RegExp(`\\[${escapeRe(code)}\\]`, "i");
    const sameSet = sorted.find((o) => re.test(o.name));
    if (sameSet) return sameSet;
  }
  return sorted[0];
}

/**
 * Se la voce aveva già set/numero (import da lista/Moxfield/Archidekt),
 * l'auto-fill dell'artwork non deve cancellarli: servono a export, Arena,
 * collezione e disambigua delle stampe. Le stampe MPC non li hanno proprio.
 */
function preservePrintMeta(
  patch: ArtworkPatch,
  item: { setCode?: string; collectorNumber?: string },
): ArtworkPatch {
  if (!item.setCode && !item.collectorNumber) return patch;
  return {
    ...patch,
    setCode: item.setCode || patch.setCode,
    collectorNumber: item.collectorNumber || patch.collectorNumber,
  };
}

function psilosXPatch(
  opt: PrintOption,
  preserve?: { setCode?: string; collectorNumber?: string },
): ArtworkPatch {
  return preservePrintMeta(
    {
      imageFront: opt.imageFull ?? opt.imageLarge ?? opt.thumb,
      imageBack: opt.imageBack,
      hasBack: opt.hasBack,
      provider: "mpc",
      providerId: opt.id,
      setCode: opt.setCode,
      collectorNumber: opt.collectorNumber,
    },
    preserve ?? {},
  );
}

export interface ArtworkPatch {
  imageFront?: string;
  imageBack?: string;
  hasBack: boolean;
  provider: CardEntry["provider"];
  providerId: string;
  setCode: string;
  collectorNumber: string;
  /** lingua della stampa trovata (ripiego compreso): per i report di import */
  langUsed?: string;
}

const SEARCH_API = "https://api.scryfall.com/cards/search";

/**
 * Cerca la carta esatta per nome (`!"Nome"`) con la lingua preferita e ripiego
 * inglese → qualsiasi. Ultima spiaggia: `/cards/named?fuzzy` che accetta anche
 * i nomi tradotti (es. "Fulmine"). Null se non trovata.
 */
export async function fetchArtworkForName(
  name: string,
  signal: AbortSignal,
  timeoutMs = 12000,
  preferred: CardLang = "any",
): Promise<ArtworkPatch | null> {
  const clean = name.trim();
  const exactQuery = frontFaceName(clean) || clean;
  if (!clean) return null;
  const ctrl = new AbortController();
  const onAbort = (): void => ctrl.abort();
  signal.addEventListener("abort", onAbort, { once: true });
  const timer = window.setTimeout(() => ctrl.abort(new Error("timeout")), timeoutMs);
  try {
    for (const lang of langAttempts(preferred)) {
      const langQ = lang ? ` lang:${lang}` : "";
      const url = `${SEARCH_API}?q=${encodeURIComponent(`!"${exactQuery}"${langQ}`)}&unique=cards`;
      const res = await scryfallFetch(url, { signal: ctrl.signal, headers: { Accept: "application/json" } });
      if (res.status === 404) continue; // lingua non disponibile: si ripiega
      if (!res.ok) throw new Error(`Scryfall ${res.status}`);
      const json = (await res.json()) as { data?: unknown[] };
      const first = json.data?.[0];
      if (!first) continue;
      const patch = await patchFromSearchResult(first, ctrl.signal);
      if (patch) return { ...patch, langUsed: lang };
    }
    // nomi tradotti (liste italiane): fuzzy named, nessun filtro lingua
    const card = await findCardByName(clean, ctrl.signal, timeoutMs);
    if (!card) return null;
    return {
      imageFront: card.imageFront,
      imageBack: card.imageBack,
      hasBack: card.hasBack,
      provider: "scryfall",
      providerId: card.id,
      setCode: card.setCode,
      collectorNumber: card.collectorNumber,
      langUsed: undefined,
    };
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}

/** Dettaglio completo (validato) del primo risultato, con fallback al risultato grezzo. */
async function patchFromSearchResult(
  first: unknown,
  signal: AbortSignal,
): Promise<ArtworkPatch | null> {
  // Dettaglio completo via provider (validato con Zod); fallback al risultato search.
  const card = await scryfallProvider
    .getCardById((first as { id?: string }).id ?? "", signal)
    .catch(() => null);
  if (!card) {
    // fallback: usa direttamente il primo risultato senza seconda chiamata
    return mapSearchResult(first);
  }
  return {
    imageFront: card.imageFront,
    imageBack: card.imageBack,
    hasBack: card.hasBack,
    provider: "scryfall",
    providerId: card.id,
    setCode: card.setCode,
    collectorNumber: card.collectorNumber,
  };
}

function mapSearchResult(raw: unknown): ArtworkPatch | null {
  const r = raw as {
    id?: string;
    image_uris?: { png?: string; large?: string; normal?: string };
    card_faces?: { image_uris?: { png?: string; large?: string; normal?: string } }[];
    set?: string;
    collector_number?: string;
  };
  if (!r || typeof r !== "object" || !r.id) return null;
  const front = r.image_uris?.png ?? r.image_uris?.large ?? r.image_uris?.normal ?? r.card_faces?.[0]?.image_uris?.png ?? r.card_faces?.[0]?.image_uris?.large;
  const back = r.card_faces?.[1]?.image_uris?.png ?? r.card_faces?.[1]?.image_uris?.large;
  if (!front) return null;
  return {
    imageFront: front,
    imageBack: back,
    hasBack: Boolean(back),
    provider: "scryfall",
    providerId: r.id,
    setCode: (r.set ?? "").toUpperCase(),
    collectorNumber: r.collector_number ?? "",
  };
}

export interface EnrichProgress {
  done: number;
  total: number;
  current: string;
}

/**
 * Arricchisce righe/voci senza artwork. Rispetta rate-limit Scryfall (~100ms tra chiamate).
 * Non solleva: le voci non trovate restano invariate.
 */
export async function enrichWithArtwork<
  T extends { name: string; imageFront?: string; setCode?: string; collectorNumber?: string },
>(
  items: T[],
  opts: {
    signal?: AbortSignal;
    delayMs?: number;
    /** lingua preferita delle stampe (ripiego inglese automatico) */
    lang?: CardLang;
    /** prima cerca la stampa MPCFill di PsilosX; se manca usa Scryfall */
    preferPsilosX?: boolean;
    onProgress?: (p: EnrichProgress) => void;
    apply: (item: T, patch: ArtworkPatch) => void | Promise<void>;
  },
): Promise<{ enriched: number; missing: string[]; fellBack: number; fromPsilosX: number }> {
  const signal = opts.signal ?? new AbortController().signal;
  const delayMs = opts.delayMs ?? 120;
  let enriched = 0;
  let fellBack = 0;
  let fromPsilosX = 0;
  const missing: string[] = [];
  const missingItems = items.filter((i) => !i.imageFront);
  let psilosXCandidates = new Map<string, PrintOption[]>();
  if (opts.preferPsilosX && missingItems.length > 0) {
    opts.onProgress?.({ done: 0, total: items.length, current: "Ricerca stampe PsilosX…" });
    try {
      psilosXCandidates = await searchMpcPrintsBatch(
        missingItems.map((i) => i.name),
        signal,
        { onlySourceNames: PSILOSX_SOURCE_NAMES },
      );
    } catch {
      psilosXCandidates = new Map();
    }
  }
  let done = 0;
  for (const item of items) {
    if (signal.aborted) break;
    done += 1;
    opts.onProgress?.({ done, total: items.length, current: item.name });
    if (item.imageFront) continue;
    let handled = false;
    if (opts.preferPsilosX) {
      const pref = pickPreferredPsilosX(
        psilosXCandidates.get(item.name.trim()) ?? [],
        item.setCode,
      );
      if (pref) {
        const patch = psilosXPatch(pref, item);
        if (patch.imageFront) {
          try {
            await opts.apply(item, patch);
            enriched += 1;
            fromPsilosX += 1;
            handled = true;
          } catch (err) {
            if (signal.aborted) break;
            void err;
          }
        }
      }
    }
    if (!handled) {
      try {
        const patch = await fetchArtworkForName(item.name, signal, undefined, opts.lang ?? "any");
        if (patch) {
          await opts.apply(item, preservePrintMeta(patch, item));
          enriched += 1;
          if (langFallback(opts.lang, patch.langUsed)) fellBack += 1;
        } else {
          missing.push(item.name);
        }
      } catch (err) {
        if (signal.aborted) break;
        missing.push(item.name);
        void err;
      }
    }
    if (done < items.length) {
      await new Promise<void>((resolve) => {
        const t = window.setTimeout(resolve, delayMs);
        signal.addEventListener("abort", () => {
          window.clearTimeout(t);
          resolve();
        }, { once: true });
      });
    }
  }
  return { enriched, missing, fellBack, fromPsilosX };
}

/** true se la lingua richiesta non c'era e la stampa arriva dal ripiego. */
function langFallback(preferred: CardLang | undefined, used: string | undefined): boolean {
  if (!preferred || preferred === "any") return false;
  return used !== preferred;
}
