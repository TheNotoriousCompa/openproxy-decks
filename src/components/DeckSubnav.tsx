import { useProjects } from "@/stores/projects";
import { useUi } from "@/stores/ui";

const WORKSPACE_TABS: { id: "studio" | "deckbuilder"; label: string }[] = [
  { id: "studio", label: "Studio" },
  { id: "deckbuilder", label: "DeckBuilder" },
];

/**
 * Barra contestuale sotto l'header quando c'è un progetto/mazzo attivo:
 * permette di passare tra Studio e DeckBuilder senza voci fisse nella nav.
 */
export function DeckSubnav(): JSX.Element | null {
  const active = useProjects((s) => s.projects.find((p) => p.id === s.activeId) ?? s.projects[0] ?? null);
  const tab = useUi((s) => s.tab);
  const setTab = useUi((s) => s.setTab);
  if (!active || (tab !== "studio" && tab !== "deckbuilder")) return null;

  return (
    <div
      className="panel flex h-10 shrink-0 items-center gap-3 border-b thin-border px-3"
      data-testid="deck-subnav"
    >
      <div className="flex min-w-0 items-center gap-2 text-xs">
        <span className="shrink-0 text-neutral-500">Progetto</span>
        <span className="max-w-[40vw] truncate font-semibold text-neutral-200" title={active.name}>
          {active.name}
        </span>
      </div>
      <nav className="ml-auto flex shrink-0 gap-1" aria-label="Workspace del progetto">
        {WORKSPACE_TABS.map((t) => {
          const current = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-pressed={current}
              data-testid={`subnav-${t.id}`}
              className={`rounded-lg px-3 py-1 text-xs ${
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
