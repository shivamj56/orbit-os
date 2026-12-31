// The app's own sheets, open from the remote and from the Connect screen alike: Settings, and what Settings opens. One at
// a time; the app keeps one of each (App.tsx).
import { useSyncExternalStore } from "react";

export type Panel = "settings" | "care" | "look" | "kids" | "cricket";

let open: Panel | null = null;
const subscribers = new Set<() => void>();

function set(next: Panel | null) {
  if (open === next) return;
  open = next;
  subscribers.forEach((f) => f());
}

/**
 * Runs once a sheet that is closing has taken its own step off the history (kit.tsx): a sheet that opened before that
 * would lose its step to it, and close again at once.
 */
export function afterSheet(next: () => void) {
  const go = () => {
    window.removeEventListener("popstate", go);
    window.clearTimeout(timer);
    next();
  };
  const timer = window.setTimeout(go, 700);
  window.addEventListener("popstate", go);
}

export const openSettings = () => set("settings");
export const openKids = () => set("kids");

/** From the panel that is open now to another one. */
export function nextPanel(panel: Panel) {
  if (!open) return set(panel);
  set(null);
  afterSheet(() => set(panel));
}

export const closePanel = () => set(null);

export function usePanel(): Panel | null {
  return useSyncExternalStore(
    (f) => {
      subscribers.add(f);
      return () => subscribers.delete(f);
    },
    () => open,
    () => open,
  );
}
