import { useEffect, useMemo, useRef, useState } from "react";
import {
  cheapestUsdFor,
  ensureCheapestPrices,
  pendingCheapestCount,
  subscribeCheapestPrices,
} from "@/services/cheapestPrices";

/**
 * Prezzi minimi USD (cache + fetch in background). Rerenderizza man mano che
 * i prezzi arrivano, così EDHPowerLevel si aggiorna in modo progressivo.
 */
export function useCheapestPrices(names: string[]): {
  usdFor: (name: string) => number | undefined;
  pending: number;
  version: number;
} {
  const namesKey = useMemo(() => [...new Set(names)].sort().join("\n"), [names]);
  const namesRef = useRef(names);
  namesRef.current = names;
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let alive = true;
    const unsub = subscribeCheapestPrices(() => {
      if (alive) setVersion((v) => v + 1);
    });
    ensureCheapestPrices(namesRef.current);
    return () => {
      alive = false;
      unsub();
    };
  }, [namesKey]);
  return { usdFor: cheapestUsdFor, pending: pendingCheapestCount(), version };
}
