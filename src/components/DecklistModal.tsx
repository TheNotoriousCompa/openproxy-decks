import { useEffect, useMemo, useRef, useState } from "react";
import { copyText } from "@/lib/clipboard";
import {
  EXPORT_FORMATS,
  buildDeckExport,
  type ExportFormat,
} from "@/lib/deckexport";
import { useDeck } from "@/stores/deck";

/**
 * Esporta la lista per i deck builder esterni.
 * I formati "sito" esportano SOLO main deck + comandante: sideboard, maybe,
 * token e custom restano fuori. "Tutte le zone" conserva il vecchio export
 * completo (stampa/MPC) con gli MPC ID opzionali.
 */
export function DecklistModal({
  onClose,
  defaultFormat = "moxfield",
}: {
  onClose: () => void;
  defaultFormat?: ExportFormat;
}): JSX.Element {
  const deck = useDeck((s) => s.deck);
  const [format, setFormat] = useState<ExportFormat>(defaultFormat);
  const [withMpcIds, setWithMpcIds] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "done" | "error">("idle");
  const [copyError, setCopyError] = useState("");
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const dialogRef = useRef<HTMLDivElement>(null);
  const copyTimer = useRef<number | undefined>(undefined);

  const hasMpcIds = useMemo(
    () => deck.some((c) => c.provider === "mpc" && c.providerId),
    [deck],
  );
  const result = useMemo(
    () => buildDeckExport(deck, format, { withMpcIds }),
    [deck, format, withMpcIds],
  );
  const info = EXPORT_FORMATS.find((f) => f.id === format) ?? EXPORT_FORMATS[0]!;

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        closeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const root = dialogRef.current;
      if (!root) return;
      const nodes = [
        ...root.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => el.offsetParent !== null);
      if (nodes.length === 0) return;
      const first = nodes[0]!;
      const last = nodes[nodes.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !root.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !root.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    setCopyState("idle");
    setCopyError("");
    window.clearTimeout(copyTimer.current);
  }, [format, withMpcIds]);

  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  const copy = async (): Promise<void> => {
    if (!result.text) return;
    const r = await copyText(result.text);
    if (r.ok) {
      setCopyState("done");
      setCopyError("");
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopyState("idle"), 1600);
    } else {
      setCopyState("error");
      setCopyError(r.error);
    }
  };

  const download = (): void => {
    if (!result.text) return;
    const blob = new Blob([result.text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = format === "full" ? "decklist.txt" : `decklist-${info.file}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const scope =
    format === "full"
      ? "Tutte le zone"
      : result.commanders > 0
        ? "Main deck + comandante"
        : "Main deck";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="deck-export-title"
        data-testid="deck-export-modal"
        className="panel thin-border flex h-[min(680px,calc(100vh-2rem))] w-full max-w-[980px] flex-col overflow-hidden rounded-lg"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 thin-border-b px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h2 id="deck-export-title" className="text-sm font-bold">
              Esporta lista
            </h2>
            <p className="mt-0.5 text-[11px] text-neutral-400" aria-live="polite">
              {scope} · {result.total} carte
              {format !== "full" && result.commanders > 0 && result.total === 100 && (
                <span className="ml-1 text-neutral-400">· 100/100</span>
              )}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="rounded-full panel-2 thin-border px-2 py-0.5 text-[10px] text-neutral-400">
              {result.unique} voci
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg panel-2 thin-border px-2.5 py-1 text-xs text-neutral-300"
            >
              Chiudi
            </button>
          </div>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 md:grid-cols-[240px_minmax(0,1fr)] md:overflow-hidden md:p-5">
          <div className="min-h-0 md:overflow-y-auto">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
              Formato
            </p>
            <div
              role="radiogroup"
              aria-label="Formato di esportazione"
              className="grid grid-cols-2 gap-1.5 md:grid-cols-1"
            >
              {EXPORT_FORMATS.map((f) => {
                const active = f.id === format;
                return (
                  <label
                    key={f.id}
                    className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                      active
                        ? "border-neutral-500 bg-[#151515]"
                        : "border-transparent hover:bg-[#111]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="export-format"
                      value={f.id}
                      checked={active}
                      autoFocus={active}
                      onChange={() => setFormat(f.id)}
                      data-testid={`export-format-${f.id}`}
                      className="mt-0.5 accent-neutral-200"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-medium text-neutral-100">
                        {f.label}
                      </span>
                      <span className="block text-[10px] leading-snug text-neutral-400">
                        {f.hint}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>

            {format === "full" && hasMpcIds && (
              <label
                className="mt-3 flex cursor-pointer items-center gap-2 thin-border-t pt-3 text-[11px] text-neutral-300"
                title="Aggiungi gli MPC Art ID in coda a ogni riga (stampa MPC)"
              >
                <input
                  type="checkbox"
                  checked={withMpcIds}
                  onChange={(e) => setWithMpcIds(e.target.checked)}
                  className="accent-neutral-200"
                />
                Includi MPC ID
              </label>
            )}

            <p className="mt-4 thin-border-t pt-3 text-[10px] leading-relaxed text-neutral-400">
              {format === "full"
                ? "Include sideboard, maybeboard, considering, token, extra e custom."
                : "Sideboard, maybeboard, considering, token, extra e custom restano fuori."}
            </p>
          </div>

          <div className="flex min-h-[300px] min-w-0 flex-col md:min-h-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                Anteprima
              </p>
              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copy()}
                  disabled={!result.text}
                  aria-live="polite"
                  data-testid="export-copy"
                  className="min-w-[78px] rounded-lg bg-neutral-200 px-3 py-1 text-xs font-semibold text-black disabled:opacity-40"
                >
                  {copyState === "done" ? "Copiata" : copyState === "error" ? "Riprova" : "Copia"}
                </button>
                <button
                  type="button"
                  onClick={download}
                  disabled={!result.text}
                  data-testid="export-download"
                  className="rounded-lg panel-2 thin-border px-3 py-1 text-xs disabled:opacity-40"
                >
                  Scarica .txt
                </button>
              </div>
            </div>

            {result.text ? (
              <pre
                data-testid="export-preview"
                aria-label="Anteprima esportazione"
                className="panel-2 thin-border min-h-0 flex-1 overflow-auto rounded-lg p-3 font-mono text-[11px] leading-relaxed whitespace-pre"
              >
                {result.text}
              </pre>
            ) : (
              <div className="panel-2 thin-border flex min-h-0 flex-1 items-center justify-center rounded-lg p-3 text-xs text-neutral-400">
                Nessuna carta da esportare.
              </div>
            )}

            <div className="mt-2 flex flex-wrap items-start justify-between gap-x-4 gap-y-1 text-[10px] leading-relaxed text-neutral-400">
              <p>{info.note}</p>
              {format === "arena" && result.missingPrint > 0 && (
                <p className="text-amber-300">
                  {result.missingPrint}{" "}
                  {result.missingPrint === 1 ? "carta senza set/numero" : "carte senza set/numero"}:
                  Arena può chiedere di sceglierle.
                </p>
              )}
            </div>

            {copyState === "error" && (
              <p className="mt-2 text-[11px] text-red-400" role="alert">
                Copia fallita: {copyError || "appunti non disponibili"}. Seleziona il testo e premi
                Ctrl+C.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
