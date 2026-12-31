// Sharing to the TV (phone/SPEC.md): what another app shared to Orbit opens on the TV. A link goes at once when a TV is
// connected, or as soon as one is; words without a link wait in the "Type on the TV" sheet.
import { useSyncExternalStore } from "react";
import { bridge, haptic, tv } from "./bridge";
import { worldNow, watchWorld } from "./store";

/** The `shared` event: what the other app gave, the link in it, and whether that is a YouTube video. */
export interface Shared {
  text: string;
  title: string | null;
  url: string | null;
  video: boolean;
}

export type Share =
  | { step: "none" }
  /** No TV answers yet: it goes when one does. */
  | { step: "waiting"; shared: Shared }
  | { step: "sending"; shared: Shared }
  /** `waits`: some TVs stop on the video's page until OK is pressed. */
  | { step: "sent"; shared: Shared; waits: boolean }
  | { step: "failed"; shared: Shared; error: string };

const NONE: Share = { step: "none" };
/** A link nobody could open for this long is let go: the person has moved on. */
const KEPT_MS = 10 * 60_000;
/** How long "On the TV now" stays; longer when there is something to do on the TV. */
const SEEN_MS = 2600;
const SEEN_WAITS_MS = 6000;

let share: Share = NONE;
/** Words shared without a link: the remote opens its typing sheet with them, once. */
let words: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let started = false;
const subscribers = new Set<() => void>();

function set(next: Share, then?: number) {
  share = next;
  clearTimeout(timer);
  if (then !== undefined) timer = setTimeout(() => set(NONE), then);
  subscribers.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  subscribers.add(f);
  return () => {
    subscribers.delete(f);
  };
};
export const shareNow = (): Share => share;
export const wordsWaiting = (): string | null => words;

export const useShare = (): Share => useSyncExternalStore(subscribe, shareNow, shareNow);
export const useSharedWords = (): string | null => useSyncExternalStore(subscribe, wordsWaiting, wordsWaiting);

/** The typing sheet has them now. */
export function wordsTaken() {
  if (words === null) return;
  words = null;
  subscribers.forEach((f) => f());
}

/** Put away: a link still waiting for a TV is let go. */
export const dropShare = () => set(NONE);

/** One more try with the link the TV did not take. */
export function shareAgain() {
  if (share.step === "failed") send(share.shared);
}

/** What was shared, in a few words: the app's own words for it, else the title it gave, else where the link goes. */
export function shareLabel({ text, title, url, video }: Shared): string {
  const said = (url ? text.replace(/https?:\/\/\S+/gi, " ") : text).replace(/\s+/g, " ").trim();
  if (said) return said;
  // YouTube gives 'Watch "Hanuman Chalisa" on YouTube', in the phone's language: the name is between the quotes.
  const quoted = title && /["“«](.+)["”»]/.exec(title)?.[1];
  if (quoted) return quoted;
  if (title) return title;
  if (video) return "YouTube";
  try {
    return new URL(url!).hostname.replace(/^www\./, "");
  } catch {
    return url ?? "";
  }
}

const connected = () => worldNow().status.state === "connected";

function send(shared: Shared) {
  set({ step: "sending", shared });
  tv.open(shared.url!)
    .then((answer) => {
      if (share.step !== "sending" || share.shared !== shared) return;
      haptic("success");
      const waits = answer?.waits === true;
      set({ step: "sent", shared, waits }, waits ? SEEN_WAITS_MS : SEEN_MS);
    })
    .catch((e: Error) => {
      if (share.step !== "sending" || share.shared !== shared) return;
      // The TV went away between the share and the link: it goes when the TV is back.
      if (!connected()) return set({ step: "waiting", shared }, KEPT_MS);
      haptic("error");
      set({ step: "failed", shared, error: e.message });
    });
}

function take(shared: Shared) {
  if (!shared.url) {
    words = shared.text;
    subscribers.forEach((f) => f());
    return;
  }
  if (connected()) send(shared);
  else set({ step: "waiting", shared }, KEPT_MS);
}

export function startShare() {
  if (started) return;
  started = true;
  bridge.on("shared", take);
  watchWorld(() => {
    if (share.step === "waiting" && connected()) send(share.shared);
  });
}
