/**
 * Client HTTP per Scryfall con coda globale, priorità, rate limit e backoff su 429.
 *
 * Scryfall consente ~10 richieste/secondo: senza coordinamento, più hook
 * (metadati, prezzi EDHPowerLevel, artwork…) possono superarlo e prendere 429
 * a catena, lasciando le carte senza tipo ("tipo in risoluzione…").
 * Qui tutte le chiamate passano da una coda seriale con spaziatura minima
 * (200 ms ≈ 5 req/s) e, su 429, un cooldown globale basato su Retry-After.
 * Le richieste interattive (ricerca) hanno priorità sulle attività in background
 * (prezzi minimi), così non restano in fila dietro decine di richieste.
 */

const IS_TEST =
  typeof import.meta !== "undefined" &&
  (import.meta as unknown as { env?: { MODE?: string } }).env?.MODE === "test";

const MIN_INTERVAL_MS = 200;
const DEFAULT_COOLDOWN_MS = 5000;
const MAX_ATTEMPTS = 3;
/** Oltre questa attesa conviene restituire subito il 429 invece di bloccare la UI. */
const MAX_INLINE_RETRY_MS = 8000;

export type ScryfallPriority = "high" | "normal" | "low";

interface Waiter {
  priority: 0 | 1 | 2;
  seq: number;
  signal: AbortSignal | null;
  resolve: (release: () => void) => void;
  cleanup: () => void;
}

const waiters: Waiter[] = [];
let active = false;
let seqCounter = 0;
let nextSlotAt = 0;
let cooldownUntil = 0;
let pumpTimer: number | null = null;

function schedulePump(): void {
  if (active) return;
  if (pumpTimer !== null) {
    window.clearTimeout(pumpTimer);
    pumpTimer = null;
  }
  if (waiters.length === 0) return;
  const now = Date.now();
  const waitUntil = Math.max(nextSlotAt, cooldownUntil);
  if (waitUntil > now) {
    pumpTimer = window.setTimeout(() => {
      pumpTimer = null;
      schedulePump();
    }, waitUntil - now);
    return;
  }
  waiters.sort((a, b) => a.priority - b.priority || a.seq - b.seq);
  const waiter = waiters.shift()!;
  waiter.cleanup();
  active = true;
  nextSlotAt = now + MIN_INTERVAL_MS;
  let released = false;
  const release = (): void => {
    if (released) return;
    released = true;
    active = false;
    schedulePump();
  };
  waiter.resolve(release);
}

/** Prenota uno slot rispettando priorità, spaziatura globale e cooldown 429. */
function acquire(priority: 0 | 1 | 2, signal?: AbortSignal | null): Promise<() => void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(() => {});
      return;
    }
    const waiter: Waiter = {
      priority,
      seq: ++seqCounter,
      signal: signal ?? null,
      resolve,
      cleanup: () => {},
    };
    if (waiter.signal) {
      const onAbort = (): void => {
        const idx = waiters.indexOf(waiter);
        if (idx >= 0) waiters.splice(idx, 1);
        waiter.cleanup();
        resolve(() => {});
        schedulePump();
      };
      waiter.cleanup = () => waiter.signal?.removeEventListener("abort", onAbort);
      waiter.signal.addEventListener("abort", onAbort, { once: true });
    }
    waiters.push(waiter);
    schedulePump();
  });
}

function retryAfterMs(res: Response): number {
  const raw = res.headers?.get?.("Retry-After");
  if (!raw) return DEFAULT_COOLDOWN_MS;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000 + 300;
  const date = Date.parse(raw);
  if (Number.isFinite(date)) return Math.max(0, date - Date.now()) + 300;
  return DEFAULT_COOLDOWN_MS;
}

/** fetch verso api.scryfall.com con coda globale, priorità e retry su 429. */
export async function scryfallFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
  opts?: { priority?: ScryfallPriority },
): Promise<Response> {
  if (IS_TEST) return fetch(input, init);
  const signal = init?.signal ?? null;
  const priority: 0 | 1 | 2 =
    opts?.priority === "high" ? 0 : opts?.priority === "low" ? 2 : 1;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const release = await acquire(priority, signal);
    let res: Response | null = null;
    let waitMs = 0;
    try {
      res = await fetch(input, init);
      if (res.status === 429) {
        waitMs = retryAfterMs(res);
        cooldownUntil = Math.max(cooldownUntil, Date.now() + waitMs);
      }
    } finally {
      release();
    }
    if (!res) throw new Error("Scryfall: risposta mancante");
    if (res.status !== 429) return res;
    // Cooldown lungo (es. 60s): non bloccare la UI, il chiamante mostra
    // l'errore e il prossimo tentativo partirà a cooldown scaduto.
    if (attempt === MAX_ATTEMPTS - 1 || waitMs > MAX_INLINE_RETRY_MS) return res;
    try {
      void res.body?.cancel().catch(() => undefined);
    } catch {
      /* body già consumato o non cancellabile */
    }
  }
  return fetch(input, init);
}
