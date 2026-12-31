// Speaking to the TV (phone/SPEC.md): which language to listen in, listening, and doing what was understood
// (understand.ts). The phone turns speech into words; Orbit only reads the words, here on the phone.
import { bridge, BridgeError, tv, type AppEntry, type TvInput, type TvState } from "../bridge";
import { currentLanguage, ENGLISH, LANGUAGES, mark, READY, systemLanguage, t, type Language } from "../i18n";
import { patchTv } from "../store";
import type { Said } from "./understand";
import { WORDS } from "./words";

const KEY = "orbit-voice";

interface Kept {
  /** The language chosen to speak in; none: the language on screen. */
  language?: string;
  /** Times something was said and understood: the sheet with the examples opens by itself until then. */
  used?: number;
}

function load(): Kept {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) || "{}");
    return kept && typeof kept === "object" ? kept : {};
  } catch {
    return {};
  }
}

function save(change: Partial<Kept>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...load(), ...change }));
  } catch {
    /* asked again next time */
  }
}

const known = (code: string): Language | undefined => (code === "en" ? ENGLISH : LANGUAGES.find((l) => l.code === code));

/** Someone who has made it work twice needs no examples first. */
export const voiceLearnt = () => (load().used ?? 0) >= 2;
export const voiceWorked = () => save({ used: Math.min(9, (load().used ?? 0) + 1) });

export const speaksIn = (): Language => known(load().language ?? "") ?? currentLanguage();
export const speakIn = (code: string) => save({ language: code });

/** Languages to choose from: the one on screen, the phone's own, and those with commands Orbit knows best. */
export function voiceChoices(phones: readonly string[] = navigatorLanguages()): Language[] {
  const wanted = [speaksIn(), currentLanguage(), ...phones.map((p) => systemLanguage([p])), known("en")!, known("hi")!];
  const out: Language[] = [];
  for (const l of wanted) if (READY.some((r) => r.code === l.code) && !out.some((o) => o.code === l.code)) out.push(l);
  // The same order every time, whichever is chosen.
  return out.slice(0, 5).sort((a, b) => a.code.localeCompare(b.code));
}

const navigatorLanguages = () => (typeof navigator === "undefined" ? [] : navigator.languages ?? [navigator.language]);

/** The tag the phone listens in: with the region it uses itself ("en-IN"), else the one the language is most at home in. */
export function listeningTag(code: string, phones: readonly string[] = navigatorLanguages()): string {
  if (code.includes("-")) return code;
  const own = phones.find((p) => p.startsWith(`${code}-`));
  if (own) return own;
  try {
    // An English phone in India listens to Indian English.
    const home = new Intl.Locale(code).maximize().region;
    const here = phones.map((p) => new Intl.Locale(p).region).find(Boolean);
    const region = code === "en" && here ? here : home;
    return region ? `${code}-${region}` : code;
  } catch {
    return code;
  }
}

/** The phone is used in India, by the region it listens for. */
export const inIndia = (language: Language) => /-IN$/.test(listeningTag(language.code));

/** The phone listens once: its guesses, the best first; none when nothing was said. */
export const listen = (language: Language) =>
  bridge
    .call<{ texts: string[] }>("listen", { language: listeningTag(language.code), prompt: t("What should the TV do?") }, 120_000)
    .then((r) => (Array.isArray(r.texts) ? r.texts.filter((s) => typeof s === "string" && s.trim()) : []));

export const stopListening = () => bridge.fire("stopListening");

/** Sentences to try, in the language spoken; none for a language Orbit has no commands in. */
export const examplesFor = (language: Language): string[] => WORDS[language.code.split("-")[0]]?.examples ?? [];

/** The TV's apps and inputs by name, asked while the person speaks. A TV that is slow to tell them is not waited for. */
export function namesOnTv(caps: ReadonlySet<string>): Promise<{ apps: AppEntry[]; inputs: TvInput[] }> {
  const soon = <T,>(ask: Promise<T[]>) => Promise.race([ask.catch(() => []), new Promise<T[]>((done) => setTimeout(() => done([]), 6000))]);
  return Promise.all([caps.has("apps") ? soon(tv.apps()) : [], caps.has("inputs") ? soon(tv.inputs()) : []]).then(([apps, inputs]) => ({ apps, inputs }));
}

const cannot = mark("This TV cannot do that from a phone.");

/** Does it, and says what in a few words. A BridgeError says why not. */
export async function act(said: Said, caps: ReadonlySet<string>, state: TvState | null): Promise<string> {
  const need = (cap: string) => {
    if (!caps.has(cap)) throw new BridgeError(cannot, 501);
  };
  switch (said.do) {
    case "volume": {
      need("volume");
      const up = said.steps > 0;
      // One after the other: some TVs drop a key that comes while they are still at the last one.
      for (let i = 0; i < Math.abs(said.steps); i++) await tv.key(up ? "volup" : "voldown");
      return up ? t("Volume up") : t("Volume down");
    }
    case "level": {
      if (!caps.has("volumeLevel")) throw new BridgeError(mark("This TV only takes louder and quieter from a phone."), 501);
      const level = Math.min(said.level, state?.max ?? 100);
      await tv.volume(level);
      patchTv({ volume: level, muted: false });
      return t("Volume {level}", { level });
    }
    case "mute":
      need("mute");
      // The key only turns it over: a TV that says it is so already is left alone.
      if (state && state.volumeKnown !== false && state.muted === said.on) return said.on ? t("Muted") : t("Sound on");
      await tv.key("mute");
      patchTv({ muted: said.on });
      return said.on ? t("Muted") : t("Sound on");
    case "key":
      if (said.key === "recents" || said.key === "settings") need(said.key);
      await tv.key(said.key);
      return "";
    case "media":
      return media(said.action, caps, state);
    case "app":
      await tv.launch(said.app.pkg);
      return t("Opening {app}", { app: said.app.label });
    case "input":
      await tv.input(said.input.id);
      return said.input.label;
    case "picture":
      if (caps.has("screenOff")) {
        await tv.screen(said.on);
        patchTv({ screen: said.on });
        return said.on ? t("The picture is on") : t("The picture is off");
      }
      // Without a picture of its own to switch, "the screen off" is the TV off.
      return said.on ? act({ do: "key", key: "home" }, caps, state) : act({ do: "off" }, caps, state);
    case "off":
      need("power");
      await tv.sleep();
      return t("Good night");
    case "offIn":
      need("timer");
      await tv.timer(said.minutes);
      return t("The TV goes off in {n} min", { n: said.minutes });
    case "search":
      return search(said.text, said.youTube, caps);
  }
}

async function media(action: Extract<Said, { do: "media" }>["action"], caps: ReadonlySet<string>, state: TvState | null): Promise<string> {
  if (!caps.has("media")) throw new BridgeError(cannot, 501);
  if (action !== "play" && action !== "pause") {
    await tv.media(action);
    return "";
  }
  const words = action === "play" ? t("Playing") : t("Paused");
  // An Orbit TV has one key for both and says which it is at; the others have a key for each, and Roku only the one.
  if (!state?.kind || state.kind === "orbit") {
    if (state && state.playing === (action === "play")) return words;
    await tv.media("play_pause");
  } else {
    await tv.media(action).catch((e: BridgeError) => {
      if (e.status !== 501 && e.status !== 400) throw e;
      return tv.media("play_pause");
    });
  }
  patchTv({ playing: action === "play" });
  return words;
}

async function search(text: string, youTube: boolean, caps: ReadonlySet<string>): Promise<string> {
  if (caps.has("search")) {
    await tv.search(text, youTube);
    return t("Looking for {words}", { words: text });
  }
  // LG and Samsung open no search with words in it: they go into the box the person has open there.
  try {
    if (!caps.has("type")) throw new BridgeError(cannot, 501);
    await tv.type(text, true);
    return t("Looking for {words}", { words: text });
  } catch (e) {
    if ((e as BridgeError).status === 0) throw e;
    throw new BridgeError(mark("Open the search box on the TV, then say it again."), 409);
  }
}
