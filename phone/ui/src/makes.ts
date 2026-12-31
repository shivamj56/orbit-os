// TVs of other makes (phone/SPEC.md, "Every TV"): what each can do from the phone, and the words for it.
import type { TvKind, TvRef, TvState } from "./bridge";

/** Everything a TV with Orbit OS can do: every control the page has. */
export const ORBIT_CAPS: readonly string[] = [
  "keys", "volume", "mute", "volumeLevel", "media", "type", "apps", "launch", "power", "pointer", "recents",
  "settings", "nowPlaying", "help", "open", "search",
];

/** True for a TV with Orbit OS (no kind, or "orbit"). */
export function isOrbit(tv: TvRef | null | undefined): boolean {
  return !tv?.kind || tv.kind === "orbit";
}

/** What the phone can do with this TV: for one with Orbit OS, with what its own build of Orbit Home says it can (`state`). */
export function capsOf(tv: TvRef | null | undefined, state?: TvState | null): ReadonlySet<string> {
  if (!tv || isOrbit(tv) || !tv.caps) return new Set([...ORBIT_CAPS, ...(state?.can ?? [])]);
  return new Set(tv.caps);
}

/** The make's own name: never translated (brand names). */
export const MAKE_NAMES: Record<TvKind, string> = {
  orbit: "Orbit OS",
  samsung: "Samsung",
  lg: "LG",
  roku: "Roku",
  androidtv: "Google TV",
  firetv: "Fire TV",
};

/** Whose rules a TV of another make follows, by the name people know. */
export const MAKERS: Partial<Record<TvKind, string>> = { samsung: "Samsung", lg: "LG", roku: "Roku", firetv: "Amazon" };

/** What a TV of each make runs: names, never translated. */
export const SYSTEMS: Partial<Record<TvKind, string>> = {
  samsung: "Tizen",
  lg: "webOS",
  roku: "Roku OS",
  androidtv: "Google TV / Android TV",
  firetv: "Fire OS",
};

/** A make whose TV can be woken over the Wi-Fi (Wake-on-LAN) when it is off. */
export const WAKES: ReadonlySet<TvKind> = new Set(["samsung", "lg"]);
