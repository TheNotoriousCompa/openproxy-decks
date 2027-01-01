import { isBasicLandName } from "@/lib/edhpowerlevel";

/**
 * Prezzi minimi disponibili in USD per carta (metodologia EDHPowerLevel).
 *
 * Scryfall, per una carta senza set specifico, restituisce la stampa più
 * recente (a volte molto più cara della più economica). EDHPowerLevel usa
 * invece il prezzo USD più basso tra tutte le stampe: qui lo otteniamo con
 * `!"Nome" usd>0&unique=prints&order=usd&dir=asc` (primo risultato = minimo),
 * in coda seriale con rate limit, cache persistente 24h e aggiornamenti
 * progressivi mentre i prezzi arrivano.
 */

const LS_KEY = "proxxied.cheapestUsd.v1";
const TTL_MS = 24 * 60 * 60 * 1000;
const REQUEST_GAP_MS = 170;
const MAX_RETRIES = 3;

interface PriceEntry {
  usd: number;
  at: number;
}

let cache: Record<string, PriceEntry> | null = null;
const listeners = new Set<() => void>();
const queue: { key: string; name: string }[] = [];
const queued = new Set<string>();
const inflight = new Set<string>();
let pumping = false;

function canonicalName(name: string): string {
  return name.split(" // ")[0]?.trim() ?? name.trim();
}

function keyOf(name: string): string {
  return canonicalName(name).toLowerCase();
}

function load(): Record<string, PriceEntry> {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(LS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, PriceEntry>) : {};
    cache = {};
    const now = Date.now();
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v.usd === "number" && Number.isFinite(v.usd) && typeof v.at === "number") {
        cache[k] = v;
      }
    }
    // prune voci scadute da oltre 7 giorni per non far crescere troppo la cache
    for (const [k, v] of Object.entries(cache)) {
      if (now - v.at > TTL_MS * 7) delete cache[k];
    }
  } catch {
    cache = {};
  }
  return cache;
}

function persist(): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(load()));
  } catch {
    /* quota piena: ignora */
  }
}

function notify(): void {
  for (const fn of listeners) fn();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/** Prezzo minimo in cache (anche leggermente stale) o undefined se mai visto. */
export function cheapestUsdFor(name: string): number | undefined {
  const c = load();
  return c[keyOf(name)]?.usd;
}

/** Numero di richieste prezzo in coda / in corso. */
export function pendingCheapestCount(): number {
  return queue.length + inflight.size;
}

export function subscribeCheapestPrices(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function fetchCheapestUsd(name: string): Promise<number | null> {
  const q = encodeURIComponent(`!"${canonicalName(name)}" usd>0`);
  const url = `https://api.scryfall.com/cards/search?q=${q}&unique=prints&order=usd&dir=asc`;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      if (res.status === 429) {
        await sleep(1400 * (attempt + 1));
        continue;
      }
      if (res.status === 404) return 0;
      if (!res.ok) return null;
      const json = (await res.json()) as { data?: { prices?: { usd?: string | null } }[] };
      const raw = json.data?.[0]?.prices?.usd;
      const n = raw ? Number.parseFloat(raw) : 0;
      return Number.isFinite(n) ? n : 0;
    } catch {
      await sleep(700);
    }
  }
  return null;
}

async function pump(): Promise<void> {
  if (pumping) return;
  pumping = true;
  try {
    while (queue.length > 0) {
      const job = queue.shift()!;
      queued.delete(job.key);
      inflight.add(job.key);
      const usd = await fetchCheapestUsd(job.name);
      inflight.delete(job.key);
      if (usd !== null) {
        load()[job.key] = { usd, at: Date.now() };
        persist();
      }
      notify();
      if (queue.length > 0) await sleep(REQUEST_GAP_MS);
    }
  } finally {
    pumping = false;
    notify();
  }
}

/** Accoda il recupero dei prezzi minimi mancanti/scaduti (senza duplicati). */
export function ensureCheapestPrices(names: string[]): void {
  const c = load();
  const now = Date.now();
  for (const raw of names) {
    const name = canonicalName(raw);
    if (!name || isBasicLandName(name)) continue;
    const key = keyOf(name);
    const entry = c[key];
    if (entry && now - entry.at < TTL_MS) continue;
    if (queued.has(key) || inflight.has(key)) continue;
    queued.add(key);
    queue.push({ key, name });
  }
  if (queue.length > 0) {
    notify();
    void pump();
  }
}
