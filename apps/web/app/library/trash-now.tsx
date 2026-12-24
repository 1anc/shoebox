"use client";

import {
  createContext,
  useContext,
  useOptimistic,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { applyTrashChange, type TrashChange, type TrashNow } from "./trash-changes";

/** Items deleted for good once their Undo notice has gone. Only one notice shows, so there's one. */
export type Leaving = Extract<TrashChange, { gone: string[] }>;

type TrashValue = TrashNow & {
  /** Changes Trash on screen. Called by useInstant (instant.tsx), for as long as an action is saving. */
  show: (change: TrashChange) => void;
  setLeaving: Dispatch<SetStateAction<Leaving | null>>;
};

const TrashContext = createContext<TrashValue>({
  count: 0,
  gone: [],
  saving: false,
  show: () => {},
  setLeaving: () => {},
});

/**
 * Trash as the owner's latest actions leave it (Issue 164). It sits around the
 * frame, so the count in the Library's ⋯ menu and the rows on the Trash
 * screen agree wherever the owner goes while a notice is still up.
 */
export function TrashProvider({ count, children }: { count: number; children: ReactNode }) {
  const [latest, show] = useOptimistic<TrashNow, TrashChange>(
    { count, gone: [], saving: false },
    applyTrashChange,
  );
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  // Waiting for its notice to go isn't saving yet.
  const now = leaving ? { ...applyTrashChange(latest, leaving), saving: latest.saving } : latest;
  return (
    <TrashContext.Provider value={{ ...now, show, setLeaving }}>{children}</TrashContext.Provider>
  );
}

export function useTrash() {
  return useContext(TrashContext);
}
