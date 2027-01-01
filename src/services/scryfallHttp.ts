/**
 * Client HTTP per Scryfall con rate limit globale e backoff su 429.
 *
 * Scryfall consente ~10 richieste/secondo: senza coordinamento, più hook
 * (metadati, prezzi EDHPowerLevel, artwork…) possono superarlo e prendere 429
 * a catena, lasciando le carte senza tipo ("tipo in risoluzione…").
 * Qui tutte le chiamate passano da una coda seriale con spaziatura minima
 * (150 ms ≈ 6,6 req/s) e, su 429, un cooldown globale basato su Retry-After.
 */

const IS_TEST =
  typeof import.meta !== "undefined" &&
  (import.meta as unknown as { env?: { MODE?: string } }).env?.MODE === "test";

const MIN_INTERVAL_MS = 150;
const DEFAULT_COOLDOWN_MS = 5000;
const MAX_ATTEMPTS = 3;

let tail: Promise<void> = Promise.resolve();
let nextSlotAt = 0;
let cooldownUntil = 0;

function sleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const done = (): void => {
      window.clearTimeout(t);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const t = window.setTimeout(done, ms);
    signal?.addEventListener("abort", done, { once: true });
  });
}

/** Prenota uno slot rispettando spaziatura globale e cooldown 429. */
async function acquire(signal?: AbortSignal | null): Promise<() => void> {
  let release!: () => void;
  const previous = tail;
  tail = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    while (!signal?.aborted) {
      const now = Date.now();
      const waitUntil = Math.max(nextSlotAt, cooldownUntil);
      if (waitUntil > now) {
        await sleep(waitUntil - now, signal);
        continue;
      }
      nextSlotAt = Date.now() + MIN_INTERVAL_MS;
      break;
    }
  } catch {
    release();
    throw new Error("aborted");
  }
  return release;
}

/** fetch verso api.scryfall.com con coda globale, retry su 429 e backoff. */
export async function scryfallFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (IS_TEST) return fetch(input, init);
  const signal = init?.signal ?? null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const release = await acquire(signal);
    let res: Response | null = null;
    try {
      res = await fetch(input, init);
      if (res.status === 429) {
        const retryAfter = Number(res.headers?.get?.("Retry-After"));
        const waitMs =
          Number.isFinite(retryAfter) && retryAfter > 0
            ? retryAfter * 1000 + 400
            : DEFAULT_COOLDOWN_MS;
        cooldownUntil = Math.max(cooldownUntil, Date.now() + waitMs);
      }
    } finally {
      release();
    }
    if (!res) throw new Error("Scryfall: risposta mancante");
    if (res.status !== 429 || attempt === MAX_ATTEMPTS - 1) return res;
  }
  return fetch(input, init);
}
