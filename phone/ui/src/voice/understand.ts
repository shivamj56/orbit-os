// What someone said to the phone, as something the TV can do (phone/SPEC.md, "Speaking to the TV"). It all happens on the
// phone: the recogniser's words go nowhere else. Nothing here guesses at a dangerous thing: the TV goes off only when it
// was named or nothing else was said with "off".
import type { AppEntry, Key, TvInput } from "../bridge";
import { APP_NAMES, WORDS, type Words } from "./words";

export type Said =
  /** Steps of the volume key: 3 for "volume up", which is about what one means. */
  | { do: "volume"; steps: number }
  | { do: "level"; level: number }
  | { do: "mute"; on: boolean }
  | { do: "key"; key: Key }
  | { do: "media"; action: "play" | "pause" | "next" | "previous" | "forward" | "rewind" }
  | { do: "app"; app: AppEntry }
  | { do: "input"; input: TvInput }
  | { do: "picture"; on: boolean }
  | { do: "off" }
  | { do: "offIn"; minutes: number }
  | { do: "search"; text: string; youTube: boolean };

export interface Room {
  /** The language spoken ("hi", "pt-BR"). */
  language: string;
  apps: readonly AppEntry[];
  inputs?: readonly TvInput[];
  /** The phone is in India: many speak Hindi to a phone that is set to English. */
  india?: boolean;
}

const ZEROS = [0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0x660, 0x6f0];

/** Small letters, no accents, no nukta (ज़ is ज), one way of writing the nasal dot, digits as 0-9, words one space apart. */
export function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f\u093c]/g, "")
    .replace(/\u0901/g, "\u0902")
    .replace(/\p{Nd}/gu, (d) => {
      const code = d.codePointAt(0)!;
      const zero = ZEROS.find((z) => code >= z && code < z + 10);
      return zero ? String(code - zero) : d;
    })
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}+]+/gu, " ")
    .trim();
}

const plains = new Map<readonly string[], string[]>();
/** A list of sayings in plain form, the longest first ("turn off the sound" before "off"). */
function sayings(list: readonly string[]): string[] {
  let kept = plains.get(list);
  if (!kept) plains.set(list, (kept = [...new Set(list.map(plain))].filter(Boolean).sort((a, b) => b.length - a.length)));
  return kept;
}

const is = (text: string, list: readonly string[] | undefined) => !!list && sayings(list).includes(text);
const has = (text: string, list: readonly string[]) => sayings(list).some((s) => ` ${text} `.includes(` ${s} `));
/** `text` without the first of these sayings found in it, or null when it has none. */
function without(text: string, list: readonly string[]): string | null {
  for (const s of sayings(list)) {
    const at = ` ${text} `.indexOf(` ${s} `);
    if (at >= 0) return `${text.slice(0, at)} ${text.slice(at + s.length)}`.replace(/\s+/g, " ").trim();
  }
  return null;
}
/** Takes these words off both ends, as long as there are any: verbs and the small words round a name. */
function peel(text: string, lists: readonly (readonly string[])[]): string {
  const words = lists.flatMap(sayings).sort((a, b) => b.length - a.length);
  let left = text;
  for (let changed = true; changed && left; ) {
    changed = false;
    for (const s of words) {
      if (left === s) return "";
      if (left.startsWith(`${s} `)) left = left.slice(s.length + 1);
      else if (left.endsWith(` ${s}`)) left = left.slice(0, -s.length - 1);
      else continue;
      changed = true;
      break;
    }
  }
  return left;
}

const compounds = new Map<Words, string[]>();
/**
 * A number said in `text`. Verbs of two words go first: Hindi's "कर दो" (do it) and "बढ़ा दो" (turn it up) end in the word
 * for two.
 */
function numberIn(text: string, w: Words): number | null {
  const digits = /(?:^| )(\d{1,3})(?: |$)/.exec(text);
  if (digits) return Number(digits[1]);
  let verbs = compounds.get(w);
  if (!verbs) {
    verbs = [w.louder, w.quieter, w.open, w.search, w.small, w.off].flatMap(sayings).filter((s) => s.includes(" "));
    compounds.set(w, verbs);
  }
  const bare = verbs.reduce((left, s) => ` ${left} `.split(` ${s} `).join(" ").trim(), text);
  for (const s of sayings(Object.keys(w.numbers))) {
    if (` ${bare} `.includes(` ${s} `)) return numbersOf(w).get(s)!;
  }
  return null;
}
const numberMaps = new Map<Words, Map<string, number>>();
function numbersOf(w: Words): Map<string, number> {
  let map = numberMaps.get(w);
  if (!map) numberMaps.set(w, (map = new Map(Object.entries(w.numbers).map(([k, v]) => [plain(k), v]))));
  return map;
}

/** "In 30 minutes", "half an hour": the minutes, or null. */
function spanIn(text: string, w: Words): number | null {
  for (const [saying, minutes] of Object.entries(w.spans).sort((a, b) => b[0].length - a[0].length)) {
    if (` ${text} `.includes(` ${plain(saying)} `)) return minutes;
  }
  const n = numberIn(text, w);
  if (n === null || n <= 0) return null;
  if (has(text, w.minutes)) return n;
  if (has(text, w.hours)) return n * 60;
  return null;
}

/** The ways an app's name may be said, the TV's own name for it first. */
function spoken(app: AppEntry): string[] {
  const own = plain(app.label);
  return [own, ...(APP_NAMES[own] ?? APP_NAMES[own.replace(/ /g, "")] ?? []).map(plain)].filter(Boolean);
}

/** The app named in `text` (the longest name said, so "YouTube Music" is not YouTube), and what is left without it. */
function appIn(text: string, apps: readonly AppEntry[]): { app: AppEntry; rest: string } | null {
  let best: { app: AppEntry; name: string } | null = null;
  for (const app of apps) {
    for (const name of spoken(app)) {
      if (` ${text} `.includes(` ${name} `) && (!best || name.length > best.name.length)) best = { app, name };
    }
  }
  return best && { app: best.app, rest: without(text, [best.name]) ?? "" };
}

function inputIn(text: string, inputs: readonly TvInput[], w: Words): TvInput | null {
  // "HDMI 2", "एचडीएमआई दो", "hdmi two".
  const socket = /(?:hdmi|एचडीएमआई|एच डी एम आई)\s*(.*)$/.exec(text);
  if (socket) {
    const n = numberIn(socket[1], w) ?? (/^\d$/.test(socket[1]) ? Number(socket[1]) : null);
    return inputs.find((i) => plain(i.port ?? i.label) === `hdmi ${n}`) ?? null;
  }
  // The name its owner gave it ("Set-top box"), with no more than "show" round it.
  return (
    inputs.find((i) => {
      const rest = i.port ? without(text, [i.label]) : null;
      return rest !== null && !peel(rest, [w.open, w.small]);
    }) ?? null
  );
}

/** `null`: nothing for this remote to do. */
function one(raw: string, room: Room, w: Words): Said | null {
  const text = plain(raw);
  if (!text) return null;
  // A saying as it is, or with "please", "on the TV" and the like round it.
  const core = peel(text, [w.small, w.tv]);
  const said = (list: readonly string[] | undefined) => is(text, list) || is(core, list);

  if (said(w.mute)) return { do: "mute", on: true };
  if (said(w.unmute)) return { do: "mute", on: false };
  if (said(w.turnUp)) return { do: "volume", steps: 3 };
  if (said(w.turnDown)) return { do: "volume", steps: -3 };
  if (said(w.pause)) return { do: "media", action: "pause" };
  if (said(w.play)) return { do: "media", action: "play" };
  for (const action of ["next", "previous", "forward", "rewind"] as const) if (said(w[action])) return { do: "media", action };

  const input = inputIn(text, room.inputs ?? [], w);
  if (input) return { do: "input", input };

  if (has(text, w.volume)) {
    const n = numberIn(text, w);
    const way = has(text, w.louder) ? 1 : has(text, w.quieter) ? -1 : 0;
    // "Down by five" is steps; "down to thirty", like "volume thirty", is a level.
    if (way && (n === null || (n > 0 && n <= 10))) return { do: "volume", steps: way * (n ?? 3) };
    if (n !== null && n <= 100) return { do: "level", level: n };
  }

  if (has(text, w.picture)) {
    const rest = peel(text, [w.picture, w.small, w.open]);
    if (is(rest, w.off) || has(text, w.off)) return { do: "picture", on: false };
    if (is(rest, w.on) || has(text, w.on)) return { do: "picture", on: true };
  }

  for (const key of Object.keys(w.keys) as (keyof Words["keys"])[]) if (said(w.keys[key])) return { do: "key", key };

  const named = appIn(text, room.apps);
  if (has(text, w.off)) {
    const minutes = spanIn(text, w);
    if (minutes !== null) return { do: "offIn", minutes };
    if (!peel(text, [w.off, w.tv, w.small])) return { do: "off" };
  }
  // "Close YouTube" is leaving it. Anything else with "off" ("पंखा बंद करो") is not for this remote.
  if (named && has(text, [...w.off, ...w.close]) && !peel(named.rest, [w.off, w.close, w.small, w.open])) return { do: "key", key: "home" };
  if (has(text, w.off)) return null;
  // "Turn the TV on", said to a TV that answers: Home wakes one that only sleeps.
  if (has(text, w.tv) && !peel(text, [w.tv, w.on, w.small, w.open])) return { do: "key", key: "home" };
  if (named) {
    const rest = peel(named.rest, [w.open, w.search, w.small]);
    if (!rest) return { do: "app", app: named.app };
    // "Hanuman Chalisa on YouTube". In any other app Orbit cannot search: the TV's own search finds it, or the app opens.
    if (plain(named.app.label).startsWith("youtube")) return { do: "search", text: rest, youTube: true };
    return { do: "search", text: rest, youTube: false };
  }
  // YouTube named on a TV that lists no apps (or lists them later) is still YouTube.
  const tube = without(text, APP_NAMES.youtube);
  if (tube !== null) {
    const rest = peel(tube, [w.open, w.search, w.small]);
    if (rest) return { do: "search", text: rest, youTube: true };
  }

  const wanted = peel(text, [w.open, w.search, w.small]);
  return wanted ? { do: "search", text: wanted, youTube: false } : null;
}

/** The words of a language, by its tag ("pt-BR" is pt's); English beside it, which people mix in everywhere. */
export const wordsFor = (language: string): Words => WORDS[language.split("-")[0]] ?? WORDS.en;

/**
 * What the person wants, from the recogniser's guesses, its best first. A later guess wins only when it is a command and
 * the best one was nothing but words to search for ("wall you'm down", then "volume down").
 */
export function understand(guesses: readonly string[], room: Room): Said | null {
  const w = wordsFor(room.language);
  const read = guesses.map((guess) => {
    const own = one(guess, room, w);
    if (own && own.do !== "search") return own;
    // English commands work in every language, and Hindi ones where Hindi is about ("awaaz kam karo", heard by a phone
    // that listens in English). Plain words to search for stay as the language spoken read them.
    const others = [WORDS.en, ...(room.india || /[\u0900-\u097f]/.test(guess) ? [WORDS.hi] : [])].filter((o) => o !== w);
    for (const other of others) {
      const command = one(guess, room, other);
      if (command && (command.do !== "search" || (command.youTube && other === WORDS.hi && own?.do === "search"))) return command;
    }
    // A sentence another language knows as "not for this remote" is not one to search for either.
    return others.some((other) => other === WORDS.hi && own && one(guess, room, other) === null) ? null : own;
  });
  return read.find((r) => r && r.do !== "search") ?? read.find(Boolean) ?? null;
}
