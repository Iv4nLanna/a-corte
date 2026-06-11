import { create } from 'zustand';
import type { GameState } from './engine/types';
import { createGame } from './engine/game';
import type { ChronicleEntry } from './engine/chronicle';

/**
 * The engine mutates `game` in place; `version` bumps tell React to re-read.
 * Pixi reads the same object directly via the stage.
 */
interface Store {
  game: GameState;
  version: number;
  selectedId: number | null;
  chronicle: ChronicleEntry[];
  muted: boolean;
  bump: () => void;
  select: (id: number | null) => void;
  addChronicle: (entries: ChronicleEntry[]) => void;
  newGame: () => void;
  setMuted: (m: boolean) => void;
}

export const useStore = create<Store>((set) => ({
  game: createGame(Date.now() % 2147483647),
  version: 0,
  selectedId: null,
  chronicle: [],
  muted: false,
  bump: () => set((s) => ({ version: s.version + 1 })),
  select: (id) => set({ selectedId: id }),
  addChronicle: (entries) =>
    set((s) => ({ chronicle: [...entries.slice().reverse(), ...s.chronicle].slice(0, 200) })),
  newGame: () =>
    set({
      game: createGame(Date.now() % 2147483647),
      version: 0,
      selectedId: null,
      chronicle: [],
    }),
  setMuted: (m) => set({ muted: m }),
}));
