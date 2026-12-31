// Sharing to the TV (phone/SPEC.md): a link opens at once on a connected TV, waits for one that is not, and says when
// the TV did not take it; words without a link go to the typing sheet.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shareLabel, type Shared } from "./share";
import { pass, pretendApp, type Answers } from "./pretend-app";

const TV = { name: "Family room", address: "192.168.1.20", port: 8090 };
const LINK = "https://youtu.be/dQw4w9WgXcQ";
const VIDEO: Shared = { text: `Evening raga ${LINK}`, title: null, url: LINK, video: true };

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function app(answers: Answers) {
  const { module, asked } = await pretendApp(async () => ({ ...(await import("./share")), ...(await import("./store")), ...(await import("./bridge")) }), answers);
  module.startShare();
  module.startWorld();
  await pass();
  const phone = (window as unknown as { orbitReceive: (m: unknown) => void }).orbitReceive;
  return { ...module, asked, tell: (event: string, data: unknown) => phone({ event, data }) };
}
const connected = { state: "connected", tv: TV, via: "wifi" };
const searching = { state: "searching", tv: null, found: [] };

describe("a shared link", () => {
  it("opens at once on a connected TV, says so, and goes", async () => {
    const o = await app({ hello: () => connected, open: () => ({ ok: true, opened: "YouTube" }) });
    o.tell("shared", VIDEO);
    expect(o.shareNow().step).toBe("sending");
    await pass(10);
    expect(o.asked("open").map((m) => m.args)).toEqual([{ url: LINK }]);
    expect(o.shareNow()).toMatchObject({ step: "sent", waits: false });
    await pass(3000);
    expect(o.shareNow().step).toBe("none");
  });

  it("waits for the TV, then goes by itself, once", async () => {
    const o = await app({ hello: () => searching, open: () => ({ ok: true }) });
    o.tell("shared", VIDEO);
    await pass(60_000);
    expect(o.shareNow().step).toBe("waiting");
    expect(o.asked("open")).toHaveLength(0);
    o.tell("status", connected);
    await pass(10);
    o.tell("status", { ...connected, via: "cloud" });
    await pass(10);
    expect(o.asked("open")).toHaveLength(1);
  });

  it("is let go after ten minutes without a TV, or when the person puts it away", async () => {
    const o = await app({ hello: () => searching });
    o.tell("shared", VIDEO);
    await pass(10 * 60_000 + 10);
    o.tell("status", connected);
    await pass(10);
    expect(o.asked("open")).toHaveLength(0);

    o.tell("status", searching);
    o.tell("shared", VIDEO);
    o.dropShare();
    o.tell("status", connected);
    await pass(10);
    expect(o.asked("open")).toHaveLength(0);
  });

  it("says what the TV answered when it did not open, and tries again when asked", async () => {
    // No answer at all is the bridge's own "The TV did not answer."
    const o = await app({ hello: () => connected });
    o.tell("shared", VIDEO);
    await pass(9000);
    expect(o.shareNow()).toMatchObject({ step: "failed", error: "The TV did not answer." });
    o.shareAgain();
    expect(o.shareNow().step).toBe("sending");
    expect(o.asked("open")).toHaveLength(2);
  });

  it("keeps the newer of two shares", async () => {
    const o = await app({ hello: () => connected, open: () => ({ ok: true }) });
    o.tell("shared", VIDEO);
    o.tell("shared", { ...VIDEO, url: "https://example.com/", video: false });
    await pass(10);
    expect(o.shareNow()).toMatchObject({ step: "sent", shared: { url: "https://example.com/" } });
  });
});

describe("shared words without a link", () => {
  it("wait for the typing sheet, and are taken once", async () => {
    const o = await app({ hello: () => connected });
    o.tell("shared", { text: "hanuman chalisa", title: null, url: null, video: false });
    expect(o.wordsWaiting()).toBe("hanuman chalisa");
    expect(o.shareNow().step).toBe("none");
    o.wordsTaken();
    expect(o.wordsWaiting()).toBeNull();
    expect(o.asked("open")).toHaveLength(0);
  });
});

describe("the name of what was shared", () => {
  it("is the app's own words, else its title, else where the link goes", () => {
    const link = (s: Partial<Shared>): Shared => ({ text: LINK, title: null, url: LINK, video: true, ...s });
    expect(shareLabel(link({ text: `Evening raga\n${LINK}` }))).toBe("Evening raga");
    expect(shareLabel(link({ title: 'Watch "Hanuman Chalisa" on YouTube' }))).toBe("Hanuman Chalisa");
    expect(shareLabel(link({ title: "A page's title" }))).toBe("A page's title");
    expect(shareLabel(link({}))).toBe("YouTube");
    expect(shareLabel(link({ text: "https://www.example.com/a", url: "https://www.example.com/a", video: false }))).toBe("example.com");
  });
});
