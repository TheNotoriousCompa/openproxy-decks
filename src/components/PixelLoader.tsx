/**
 * Caricamento pixel-art: un rettangolo 8×2 di pixel con una testa luminosa
 * che scorre a destra, tiene, torna indietro lasciando una scia a scalini
 * (stesso principio dello spinner "blocks" di opencode). CSS puro.
 *
 * Riutilizzato sulle carte in caricamento (overlay) e, in verde e compatto,
 * accanto allo stato "Carico print…" del DeckBuilder.
 */
interface PixelLoaderProps {
  /** colore dei pixel accesi */
  tone?: "light" | "green";
  /** md = sulle carte, sm = inline accanto a una scritta */
  size?: "sm" | "md";
  className?: string;
}

const COLS = 8;
const ROWS = 2;

export function PixelLoader({ tone = "light", size = "md", className }: PixelLoaderProps): JSX.Element {
  return (
    <span
      className={`px-loader px-loader-${size} px-loader-${tone}${className ? ` ${className}` : ""}`}
      data-testid="pixel-loader"
      aria-hidden="true"
    >
      {Array.from({ length: COLS * ROWS }, (_, i) => (
        <span key={i} className={`px-c${i % COLS}`} />
      ))}
    </span>
  );
}
