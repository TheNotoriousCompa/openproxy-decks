import { create } from "zustand";

interface ArtworkReloadState {
  /** incrementato per forzare il ricaricamento di tutte le anteprime */
  epoch: number;
  reload: () => void;
}

export const useArtworkReload = create<ArtworkReloadState>()((set) => ({
  epoch: 0,
  reload: () => set((s) => ({ epoch: s.epoch + 1 })),
}));
