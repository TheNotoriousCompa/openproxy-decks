import { useProjects } from "@/stores/projects";
import { useUi } from "@/stores/ui";

const WORKSPACE_TABS: { id: "studio" | "deckbuilder"; label: string }[] = [
  { id: "deckbuilder", label: "DeckBuilder" },
  { id: "studio", label: "Studio" },
];

/**
 * Barra contestuale sotto l'header quando c'è un progetto/mazzo attivo:
 * permette di passare tra DeckBuilder e Studio senza voci fisse nella nav.
 * Il nome del progetto non si ripete: è già il titolo nelle due viste.
 */
export function DeckSubnav(): JSX.Element | null {
  const active = useProjects((s) => s.projects.find((p) => p.id === s.activeId) ?? s.projects[0] ?? null);
  const tab = useUi((s) => s.tab);
  const setTab = useUi((s) => s.setTab);
  if (!active || (tab !== "studio" && tab !== "deckbuilder")) return null;

  return (
    <div
      className="panel flex h-12 shrink-0 items-center justify-center border-b thin-border px-3"
      data-testid="deck-subnav"
    >
      <nav className="grid w-64 grid-cols-2 gap-1.5" aria-label="Workspace del progetto">
        {WORKSPACE_TABS.map((t) => {
          const current = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-pressed={current}
              data-testid={`subnav-${t.id}`}
              className={`rounded-lg px-3 py-1.5 text-center text-sm ${
                current
                  ? "bg-neutral-200 font-semibold text-black"
                  : "text-neutral-400 hover:bg-neutral-900 hover:text-neutral-200"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
