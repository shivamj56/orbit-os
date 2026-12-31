// "Is your TV compatible?" (phone/SPEC.md): the TVs on this Wi-Fi, what Orbit can do on each of them, and when the page
// shows by itself. It only looks: nothing here changes a TV or the one the phone is connected to.
import { useSyncExternalStore } from "react";
import { bridge, setupTv, type SetupTvFound, type Status, type TvKind, type TvRef } from "./bridge";
import { whenIntroDone } from "./intro/store";
import { isOrbit } from "./makes";
import { t } from "./i18n";
import { afterSheet } from "./ui/panel";

/**
 * "on": Orbit OS is on the TV. "full": the full Orbit OS can go on it. "remote": its maker lets no app change the home
 * screen, so Orbit is its remote. "unsure": it answered, but nothing showed what it runs.
 */
export type Verdict = "on" | "full" | "remote" | "unsure";

export interface CheckedTv {
  name: string;
  address: string;
  verdict: Verdict;
  /** The make, when the TV showed it (null for a TV known only by a Google Cast advert, or with Orbit OS). */
  kind: TvKind | null;
  model: string | null;
  software: string | null;
  inches: number | null;
  /** What chooseTv takes to connect to the TV as it is now; null when there is nothing to connect to yet. */
  connect: TvRef | null;
}

// ---- what the search found, worked into one list ----

/** Orbit OS answers phones here (Orbit Home's door). */
const DOOR_PORT = 8090;

/** Which of two sightings of one address knows more about it. */
const SURE: Record<Verdict, number> = { unsure: 0, full: 1, remote: 2, on: 3 };
/** The order on the page: the TVs that can have everything first. */
const ORDER: Record<Verdict, number> = { on: 0, full: 1, remote: 2, unsure: 3 };

/** Where LG and Samsung write the screen's size in a model: OLED55C3PSA, 43UQ7500PSF, QA55Q60T, 82GXARRS. */
const SIZED: Partial<Record<TvKind, RegExp>> = {
  lg: /^(?:OLED|QNED|NANO)?(\d{2,3})[A-Z]/,
  samsung: /^(?:[A-Z]{2})?(\d{2,3})[A-Z]/,
};

/** The screen's diagonal read from the model, or null when this make's models do not say it. */
export function inchesOf(kind: TvKind | null, model: string | null): number | null {
  const found = kind && model ? SIZED[kind]?.exec(model) : null;
  const inches = found ? Number(found[1]) : 0;
  return inches >= 19 && inches <= 130 ? inches : null;
}

function fromRef(tv: TvRef): CheckedTv {
  const kind = isOrbit(tv) ? null : tv.kind!;
  const model = tv.model ?? null;
  return {
    name: tv.name,
    address: tv.address,
    verdict: !kind ? "on" : kind === "androidtv" ? "full" : "remote",
    kind,
    model,
    software: tv.software ?? null,
    inches: tv.inches ?? inchesOf(kind, model),
    connect: tv,
  };
}

function fromScan(tv: SetupTvFound): CheckedTv {
  return {
    name: tv.name || "TV",
    address: tv.address,
    verdict: tv.orbit ? "on" : tv.android ? "full" : "unsure",
    kind: null,
    model: tv.model ?? null,
    software: null,
    inches: null,
    connect: tv.orbit ? { name: tv.name || "TV", address: tv.address, port: DOOR_PORT } : null,
  };
}

/** Everything known about the TVs here: the one this phone uses, the ones the first screen found, and Setup's scan. */
export function checkTvs(status: Pick<Status, "tv" | "found">, tvs: SetupTvFound[], others: TvRef[]): CheckedTv[] {
  const here = status.tv && status.tv.address !== "cloud" ? [status.tv] : [];
  const seen = [...[...here, ...(status.found ?? []), ...others].map(fromRef), ...tvs.map(fromScan)];
  const byAddress = new Map<string, CheckedTv>();
  for (const tv of seen) {
    if (!tv.address) continue;
    const known = byAddress.get(tv.address);
    if (!known) {
      byAddress.set(tv.address, tv);
      continue;
    }
    const [best, rest] = SURE[tv.verdict] > SURE[known.verdict] ? [tv, known] : [known, tv];
    byAddress.set(tv.address, {
      ...best,
      name: best.name === "TV" ? rest.name : best.name,
      model: best.model ?? rest.model,
      software: best.software ?? rest.software,
      inches: best.inches ?? rest.inches,
      connect: best.connect ?? rest.connect,
    });
  }
  return [...byAddress.values()].sort((a, b) => ORDER[a.verdict] - ORDER[b.verdict] || a.name.localeCompare(b.name));
}

// ---- what works on a TV ----

export type Feature = "remote" | "apps" | "typing" | "home" | "help";

/** What Orbit does on this TV, and what its maker keeps locked. A TV nobody could place gets neither list. */
export function featuresOf(tv: Pick<CheckedTv, "verdict">): { works: Feature[]; locked: Feature[] } {
  const always: Feature[] = ["remote", "apps", "typing"];
  if (tv.verdict === "unsure") return { works: [], locked: [] };
  return tv.verdict === "remote" ? { works: always, locked: ["home", "help"] } : { works: [...always, "home", "help"], locked: [] };
}

// ---- the page: open, looking, and the TV chosen on it ----

/** Rounds of the 4 s scan while the page is open, then "Look again". */
const ROUNDS = 4;

interface Compat {
  open: boolean;
  busy: boolean;
  /** Rounds of looking done since the page opened: after the first, "nothing here" is worth saying. */
  rounds: number;
  tvs: SetupTvFound[];
  others: TvRef[];
  /** The address of the TV being looked at; null on the list. */
  chosen: string | null;
  error: string | null;
}

const closed = (): Compat => ({ open: false, busy: false, rounds: 0, tvs: [], others: [], chosen: null, error: null });
let compat = closed();
const subscribers = new Set<() => void>();

function set(next: Partial<Compat>) {
  compat = { ...compat, ...next };
  subscribers.forEach((f) => f());
}

export function useCompat(): Compat {
  return useSyncExternalStore(
    (f) => {
      subscribers.add(f);
      return () => subscribers.delete(f);
    },
    () => compat,
    () => compat,
  );
}

/** For tests: the page as it is now. */
export const compatNow = () => compat;

export function openCompat() {
  if (compat.open) return;
  set({ ...closed(), open: true });
  look();
}

/** From another sheet that is closing: once its own step of history has come off, or that would close this page too. */
export function openCompatNext() {
  afterSheet(openCompat);
}

export function closeCompat() {
  if (!compat.open) return;
  job++;
  // What was found stays while the sheet slides away; the next opening starts afresh.
  set({ open: false, busy: false });
}

export const chooseChecked = (address: string | null) => set({ chosen: address });

let job = 0;

/** Newer sightings replace older ones; a TV that missed one round stays. */
const merged = <T extends { address: string }>(old: T[], fresh: T[]): T[] => [
  ...old.filter((o) => !fresh.some((f) => f.address === o.address)),
  ...fresh.filter((f) => f && typeof f.address === "string" && f.address),
];

export async function look() {
  if (!compat.open) return;
  const mine = ++job;
  set({ busy: true, error: null });
  for (let round = 0; round < ROUNDS; round++) {
    try {
      const { tvs, others } = await setupTv.scan(4);
      if (mine !== job) return;
      const now = merged(compat.others, others ?? []);
      // Known by its make now, though an earlier round had only its Google Cast advert.
      set({ others: now, tvs: merged(compat.tvs, tvs ?? []).filter((x) => !now.some((o) => o.address === x.address)) });
    } catch (e) {
      if (mine !== job) return;
      set({ error: (e as Error).message || t("Orbit could not look on this Wi-Fi.") });
    }
    set({ rounds: compat.rounds + 1 });
    if (round < ROUNDS - 1) await new Promise((r) => setTimeout(r, 1200));
    if (mine !== job) return;
  }
  set({ busy: false });
}

// ---- showing by itself ----

const SHOWN_KEY = "orbit-compat-shown";
/** After the intro: long enough for the first screen to be seen under the page that comes over it. */
const AFTER_INTRO = 900;

function kept(): boolean {
  try {
    return localStorage.getItem(SHOWN_KEY) === "1";
  } catch {
    // No storage to remember it by: better never by itself than at every start.
    return true;
  }
}

/** Once, to a person with no TV yet, and never over something they already opened. */
export const popsUp = (now: { shown: boolean; hasTv: boolean; busy: boolean }) => !now.shown && !now.hasTv && !now.busy;

/**
 * At the start of the app, once the intro is over. `now` says what the screens show at that moment. In a browser (the
 * demo on the website) only with `?compat`, which also ignores that it was shown before.
 */
export function popUpAtStart(now: () => { hasTv: boolean; busy: boolean }): () => void {
  let asked = false;
  try {
    asked = new URLSearchParams(location.search).has("compat");
  } catch {
    asked = false;
  }
  if (!asked && (!bridge.native || bridge.demo || kept())) return () => {};
  let timer = 0;
  const off = whenIntroDone(() => {
    timer = window.setTimeout(() => {
      if (!popsUp({ shown: !asked && kept(), ...now() })) return;
      try {
        localStorage.setItem(SHOWN_KEY, "1");
      } catch {
        /* shown for this run only */
      }
      openCompat();
    }, AFTER_INTRO);
  });
  return () => {
    off();
    window.clearTimeout(timer);
  };
}
