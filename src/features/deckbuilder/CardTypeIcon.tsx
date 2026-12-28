import type { CardCategory } from "@/lib/cardtype";

export type CardTypeIconKind = CardCategory | "commander";

/**
 * Icone di tipo carta disegnate a mano (stroke coerente, 14×14): usate nei
 * gruppi della vista a colonne e nel recap ad icone sotto il deck.
 */
export function CardTypeIcon({
  type,
  className = "h-3.5 w-3.5",
}: {
  type: CardTypeIconKind;
  className?: string;
}): JSX.Element {
  const common = {
    viewBox: "0 0 14 14",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.35,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": true,
  };
  switch (type) {
    case "commander":
      return (
        <svg {...common}>
          <path d="M2 10.5h10M2.5 4.5l2.4 2L7 3l2.1 3.5 2.4-2-1 5.5h-7z" />
        </svg>
      );
    case "creatures":
      return (
        <svg {...common}>
          <ellipse cx="7" cy="8.6" rx="2.4" ry="2" />
          <circle cx="3.4" cy="5.6" r="1.05" />
          <circle cx="5.7" cy="3.8" r="1.05" />
          <circle cx="8.3" cy="3.8" r="1.05" />
          <circle cx="10.6" cy="5.6" r="1.05" />
        </svg>
      );
    case "artifacts":
      return (
        <svg {...common}>
          <path d="M7 1.7 11.7 4.3v5.4L7 12.3 2.3 9.7V4.3z" />
          <circle cx="7" cy="7" r="1.7" />
        </svg>
      );
    case "enchantments":
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="4.4" />
          <path d="M7 2.8c1.5 2 1.5 6.4 0 8.4M2.8 7c2-1.4 6.4-1.4 8.4 0" />
        </svg>
      );
    case "instants":
      return (
        <svg {...common}>
          <path d="M7.7 1.4 3 8h3.1l-.8 4.6L10 6H6.8z" />
        </svg>
      );
    case "sorceries":
      return (
        <svg {...common}>
          <path d="M7.2 1.5c.9 2.2 3.1 3.3 3.1 6.1a3.3 3.3 0 0 1-6.6 0c0-1.3.5-2.3 1.3-3.3.2 1 .8 1.5 1.4 1.7-.2-1.6 0-3.1.8-4.5z" />
        </svg>
      );
    case "planeswalkers":
      return (
        <svg {...common}>
          <path d="M7 1.3 8.3 5.7 12.7 7 8.3 8.3 7 12.7 5.7 8.3 1.3 7 5.7 5.7z" />
        </svg>
      );
    case "battles":
      return (
        <svg {...common}>
          <path d="M2.5 2.5 9.8 9.8M3.7 9.8 9.8 3.7M2.4 2.4l1.8.3M9.8 9.8l1.8.0M9.8 3.7l1.8-1.3M2.4 9.8l1.3-1.3" />
        </svg>
      );
    case "lands":
      return (
        <svg {...common}>
          <path d="M1.5 11.7 5.7 3l2.4 4.2L9.6 5l2.9 6.7z" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <rect x="3" y="1.7" width="8" height="10.6" rx="1.3" />
          <path d="M5 5h4M5 8h3" />
        </svg>
      );
  }
}
