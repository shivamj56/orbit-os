// Doing what was said (voice.ts): each command reaches the TV the way that make takes it, and what a TV cannot do is said
// instead of half done.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TvState } from "../bridge";
import { pass, pretendApp, type Answers } from "../pretend-app";
import type { Said } from "./understand";

const ORBIT = new Set(["volume", "volumeLevel", "mute", "media", "type", "apps", "launch", "power", "recents", "settings", "search"]);
const LG = new Set(["volume", "volumeLevel", "mute", "media", "type", "apps", "launch", "power", "settings", "inputs", "screenOff"]);
const now = (over: Partial<TvState> = {}) => ({ volume: 20, max: 30, muted: false, playing: true, ...over }) as TvState;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const yes: Answers = Object.fromEntries(["key", "media", "volume", "launch", "input", "screen", "sleep", "search", "type", "timer"].map((op) => [op, () => ({})]));

async function app(answers: Answers = yes) {
  const { module, asked } = await pretendApp(async () => ({ ...(await import("./voice")), ...(await import("../bridge")) }), answers);
  /** What was said, done; and what the TV was sent for it. */
  const doing = async (said: Said, caps: ReadonlySet<string>, state: TvState | null = now()) => {
    const done = module.act(said, caps, state).catch((e: Error) => `! ${e.message}`);
    await pass(9000);
    return done;
  };
  return { ...module, asked, doing };
}

describe("what the TV is sent", () => {
  it("steps the volume one key at a time, or sets a level no higher than the TV goes", async () => {
    const o = await app();
    expect(await o.doing({ do: "volume", steps: -3 }, LG)).toBe("Volume down");
    expect(o.asked("key").map((m) => m.args.key)).toEqual(["voldown", "voldown", "voldown"]);
    expect(await o.doing({ do: "level", level: 80 }, LG)).toBe("Volume 30");
    expect(o.asked("volume")[0].args).toEqual({ level: 30 });
    expect(await o.doing({ do: "level", level: 20 }, new Set(["volume"]))).toBe("! This TV only takes louder and quieter from a phone.");
  });

  it("mutes only a TV that is not muted already", async () => {
    const o = await app();
    await o.doing({ do: "mute", on: true }, LG, now({ muted: true }));
    expect(o.asked("key")).toHaveLength(0);
    await o.doing({ do: "mute", on: true }, LG, now({ muted: false }));
    // A TV that does not tell its volume does not tell this either: the key is all there is.
    await o.doing({ do: "mute", on: true }, LG, now({ muted: true, volumeKnown: false }));
    expect(o.asked("key").map((m) => m.args.key)).toEqual(["mute", "mute"]);
  });

  it("pauses what plays and never starts it: one key on an Orbit TV, two on others, and Roku's one", async () => {
    const o = await app();
    await o.doing({ do: "media", action: "pause" }, ORBIT, now({ playing: false }));
    expect(o.asked("media")).toHaveLength(0);
    await o.doing({ do: "media", action: "pause" }, ORBIT, now({ playing: true }));
    await o.doing({ do: "media", action: "pause" }, LG, now({ kind: "lg", playing: false }));
    expect(o.asked("media").map((m) => m.args.action)).toEqual(["play_pause", "pause"]);
  });

  it("goes to YouTube's results, or into the box that is open on a TV without a search of its own", async () => {
    const o = await app();
    expect(await o.doing({ do: "search", text: "evening raga", youTube: true }, ORBIT)).toBe("Looking for evening raga");
    expect(o.asked("search")[0].args).toEqual({ text: "evening raga", youTube: true });
    await o.doing({ do: "search", text: "evening raga", youTube: true }, LG);
    expect(o.asked("type")[0].args).toEqual({ text: "evening raga", submit: true });
  });

  it("switches the TV off for 'screen off' only where the picture alone cannot go", async () => {
    const o = await app();
    await o.doing({ do: "picture", on: false }, LG);
    expect(o.asked("screen")[0].args).toEqual({ on: false });
    expect(o.asked("sleep")).toHaveLength(0);
    await o.doing({ do: "picture", on: false }, ORBIT);
    expect(o.asked("sleep")).toHaveLength(1);
  });

  it("never switches the TV off now when 'in half an hour' is not to be had", async () => {
    const o = await app();
    expect(await o.doing({ do: "offIn", minutes: 30 }, LG)).toBe("! This TV cannot do that from a phone.");
    expect(o.asked("sleep")).toHaveLength(0);
    expect(await o.doing({ do: "offIn", minutes: 30 }, new Set([...ORBIT, "timer"]))).toBe("The TV goes off in 30 min");
    expect(o.asked("timer")[0].args).toEqual({ minutes: 30 });
  });
});

describe("the language to listen in", () => {
  it("has the phone's own region when the phone speaks it, else where it is most at home", async () => {
    const o = await app();
    expect(o.listeningTag("hi", ["en-IN"])).toBe("hi-IN");
    expect(o.listeningTag("en", ["en-GB", "hi-IN"])).toBe("en-GB");
    expect(o.listeningTag("en", ["hi-IN"])).toBe("en-IN");
    expect(o.listeningTag("ta", [])).toBe("ta-IN");
    expect(o.listeningTag("pt-BR", ["en-US"])).toBe("pt-BR");
  });

  it("offers the one on screen, the phone's, English and Hindi, each once", async () => {
    const o = await app();
    expect(o.voiceChoices(["mr-IN", "en-IN"]).map((l) => l.code)).toEqual(["en", "hi", "mr"]);
    o.speakIn("hi");
    expect(o.speaksIn().code).toBe("hi");
  });
});

describe("the sheet with examples", () => {
  it("comes first until it has worked twice", async () => {
    const o = await app();
    expect(o.voiceLearnt()).toBe(false);
    o.voiceWorked();
    expect(o.voiceLearnt()).toBe(false);
    o.voiceWorked();
    expect(o.voiceLearnt()).toBe(true);
  });
});
