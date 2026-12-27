import { useProjects } from "@/stores/projects";
import { profileOfManifest, type DeckProfile } from "@/lib/deckformats";
import type { ProjectManifest } from "@/types";

function activeManifest(s: ReturnType<typeof useProjects.getState>): ProjectManifest | null {
  const p = s.projects.find((x) => x.id === s.activeId) ?? s.projects[0];
  return p?.manifest ?? null;
}

/** Profilo del progetto attivo (formato, tipo, funzioni Commander). */
export function useDeckProfile(): DeckProfile {
  const manifest = useProjects((s) => activeManifest(s));
  return profileOfManifest(manifest);
}

/** Solo il flag Commander: selector booleano stabile per liste/card. */
export function useCommanderEnabled(): boolean {
  return useProjects((s) => profileOfManifest(activeManifest(s)).commanderEnabled);
}
