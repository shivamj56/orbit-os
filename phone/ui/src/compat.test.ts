// "Is your TV compatible?" (phone/SPEC.md): which answer each TV gets, how sightings of one TV are put together, and
// when the page shows by itself.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SetupTvFound, TvRef } from "./bridge";
import { checkTvs, featuresOf, inchesOf, popsUp } from "./compat";
import { pass, pretendApp } from "./pretend-app";

const LG: TvRef = { name: "LG OLED55C3PSA", address: "192.168.1.30", port: 3001, kind: "lg", model: "OLED55C3PSA" };
const LG_CAST: SetupTvFound = { name: "LG OLED", address: LG.address, model: null, orbit: false, android: false };
const GOOGLE_TV: SetupTvFound = { name: "Bedroom", address: "192.168.1.40", model: "BRAVIA 4K UR2", orbit: false, android: true };
const nothing = { tv: null, found: [] };
const answers = (tvs: ReturnType<typeof checkTvs>) => Object.fromEntries(tvs.map((tv) => [tv.name, tv.verdict]));

describe("the answer for a TV", () => {
  it("is the remote for every make whose home screen no app may change", () => {
    const others = (["samsung", "lg", "roku", "firetv"] as const).map((kind, i): TvRef => ({ name: kind, address: `10.0.0.${i}`, port: 1, kind }));
    expect(answers(checkTvs(nothing, [], others))).toEqual({ samsung: "remote", lg: "remote", roku: "remote", firetv: "remote" });
  });

  it("is the full Orbit OS only for a TV that showed it is an Android TV", () => {
    const chromecast: SetupTvFound = { name: "Guest room", address: "192.168.1.44", model: "Chromecast", orbit: false, android: false };
    expect(answers(checkTvs(nothing, [GOOGLE_TV, chromecast], []))).toEqual({ Bedroom: "full", "Guest room": "unsure" });
  });

  it("is that Orbit OS is on it, and how to reach it, for a TV that answers as one", () => {
    const [tv] = checkTvs(nothing, [{ name: "Family room", address: "192.168.1.20", model: "MiTV-AXFU0", orbit: true }], []);
    expect(tv.verdict).toBe("on");
    expect(tv.connect).toEqual({ name: "Family room", address: "192.168.1.20", port: 8090 });
  });

  it("comes with what works, and what the maker keeps locked", () => {
    expect(featuresOf({ verdict: "remote" })).toEqual({ works: ["remote", "apps", "typing"], locked: ["home", "help"] });
    expect(featuresOf({ verdict: "full" }).locked).toEqual([]);
    expect(featuresOf({ verdict: "unsure" })).toEqual({ works: [], locked: [] });
  });
});

describe("one list from every search", () => {
  it("has an LG once, as an LG, though its Google Cast advert was seen too", () => {
    const tvs = checkTvs(nothing, [LG_CAST], [LG]);
    expect(tvs).toHaveLength(1);
    expect(tvs[0]).toMatchObject({ verdict: "remote", kind: "lg", model: "OLED55C3PSA", inches: 55, connect: LG });
  });

  it("keeps what only one of two sightings knew", () => {
    const asRemote: TvRef = { name: "Android TV", address: GOOGLE_TV.address, port: 6466, kind: "androidtv" };
    const [tv] = checkTvs({ tv: null, found: [asRemote] }, [GOOGLE_TV], []);
    expect(tv).toMatchObject({ verdict: "full", model: "BRAVIA 4K UR2", connect: asRemote });
  });

  it("starts with the TVs that can have everything, and leaves out a TV reached through the cloud", () => {
    const here: TvRef = { name: "Family room", address: "192.168.1.20", port: 8090 };
    const unknown: SetupTvFound = { name: "A box", address: "192.168.1.9", model: null, orbit: false };
    expect(checkTvs({ tv: here, found: [] }, [unknown, GOOGLE_TV], [LG]).map((tv) => tv.verdict)).toEqual(["on", "full", "remote", "unsure"]);
    expect(checkTvs({ tv: { ...here, address: "cloud", port: 0 }, found: [] }, [], [])).toEqual([]);
  });
});

describe("the screen's size", () => {
  it("is read from LG's and Samsung's models, and from no one else's", () => {
    const sizes: [Parameters<typeof inchesOf>[0], string | null, number | null][] = [
      ["lg", "OLED55C3PSA", 55],
      ["lg", "43UQ7500PSF", 43],
      ["lg", "65QNED80SRA", 65],
      ["lg", "LG Smart TV", null],
      ["samsung", "QA55Q60TAKXXL", 55],
      ["samsung", "82GXARRS", 82],
      ["samsung", "UE48JU6400", 48],
      ["roku", "65R613", null],
      ["lg", null, null],
      [null, "OLED55C3PSA", null],
    ];
    for (const [kind, model, inches] of sizes) expect(inchesOf(kind, model), `${kind} ${model}`).toBe(inches);
  });
});

describe("the page", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const load = () => import("./compat");
  const empty = { hasTv: false, busy: false };

  it("shows by itself once: at the first start with no TV yet, and never again", async () => {
    const phone = new Map<string, string>();
    const first = await pretendApp(load, { setupScan: () => ({ tvs: [], others: [] }) }, phone);
    first.module.popUpAtStart(() => empty);
    expect(first.module.compatNow().open).toBe(false);
    await pass(1000);
    expect(first.module.compatNow().open).toBe(true);

    const second = await pretendApp(load, {}, phone);
    second.module.popUpAtStart(() => empty);
    await pass(5000);
    expect(second.module.compatNow().open).toBe(false);
  });

  it("waits for the intro, and stays away from someone who has a TV or is busy", async () => {
    expect(popsUp({ shown: false, hasTv: true, busy: false })).toBe(false);
    expect(popsUp({ shown: false, hasTv: false, busy: true })).toBe(false);
    const phone = new Map<string, string>();
    const { module } = await pretendApp(async () => ({ ...(await load()), ...(await import("./intro/store")) }), {}, phone);
    module.introStarts();
    module.popUpAtStart(() => empty);
    await pass(5000);
    expect(module.compatNow().open).toBe(false);
    module.introEnds();
    await pass(1000);
    expect(module.compatNow().open).toBe(true);
  });

  it("still shows at a later start when a TV was in the way at the first", async () => {
    const phone = new Map<string, string>();
    const first = await pretendApp(load, {}, phone);
    first.module.popUpAtStart(() => ({ hasTv: true, busy: false }));
    await pass(1000);
    const later = await pretendApp(load, {}, phone);
    later.module.popUpAtStart(() => empty);
    await pass(1000);
    expect(later.module.compatNow().open).toBe(true);
  });

  it("looks for about half a minute, keeps a TV that missed a round, and stops when it closes", async () => {
    let round = 0;
    const { module, asked } = await pretendApp(load, { setupScan: () => (++round === 1 ? { tvs: [GOOGLE_TV, LG_CAST], others: [] } : { tvs: [LG_CAST], others: [LG] }) });
    module.openCompat();
    await pass();
    expect(module.compatNow().tvs.map((tv) => tv.address)).toEqual([GOOGLE_TV.address, LG.address]);
    await pass(1200);
    // The LG is known by its make now; the Google TV was not seen this time.
    expect(module.compatNow().tvs.map((tv) => tv.address)).toEqual([GOOGLE_TV.address]);
    expect(module.compatNow().others).toEqual([LG]);
    module.closeCompat();
    await pass(20_000);
    expect(asked("setupScan")).toHaveLength(2);

    module.openCompat();
    await pass(20_000);
    expect(asked("setupScan")).toHaveLength(6);
    expect(module.compatNow().busy).toBe(false);
  });
});

describe("what a TV said of itself", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const TV = { name: "Family room", address: "192.168.1.20", port: 8090 };
  const connected = (tv: TvRef) => ({ state: "connected", tv, via: "wifi" });

  it("is known while it sleeps, and at the next start, for the TVs last used", async () => {
    const phone = new Map<string, string>();
    const { module, say } = await pretendApp(() => import("./store"), {}, phone);
    module.startWorld();
    say("status", connected(TV));
    say("tvstate", { can: ["message", "self"], self: "tv", store: true, volume: 24 });
    say("status", { ...connected(TV), state: "offline" });
    expect(module.worldNow().tv).toBeNull();
    expect(module.lastSaid(TV.address)).toMatchObject({ can: ["message", "self"], self: "tv", store: true });
    expect(module.lastSaid("192.168.1.99")).toBeNull();
    expect(module.lastSaid(undefined)).toBeNull();

    const later = (await pretendApp(() => import("./store"), {}, phone)).module;
    expect(later.lastSaid(TV.address)?.self).toBe("tv");
  });

  it("is what it says now, each TV for itself, the same TV through the cloud too", async () => {
    const { module, say } = await pretendApp(() => import("./store"));
    module.startWorld();
    say("status", connected(TV));
    say("tvstate", { can: ["self"], self: "orbit" });
    say("status", connected({ ...TV, address: "cloud", port: 0 }));
    say("tvstate", { can: ["message"] });
    expect(module.lastSaid(TV.address)?.can).toEqual(["self"]);
    expect(module.lastSaid("cloud")?.can).toEqual(["message"]);
    say("status", connected(TV));
    say("tvstate", { can: ["message"] });
    expect(module.lastSaid(TV.address)).toEqual({ at: TV.address, can: ["message"] });
    // An LG has no Orbit on it, whatever it answers.
    say("status", connected(LG));
    say("tvstate", { can: ["link"] });
    expect(module.lastSaid(LG.address)).toBeNull();
  });
});

describe("the guide", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const load = () => import("./guide");

  it("stops for good once the person has done the step", async () => {
    const phone = new Map<string, string>();
    const first = await pretendApp(load, {}, phone);
    expect(first.module.guideWaits("tap")).toBe(true);
    first.module.guideDone("tap");
    const later = await pretendApp(load, {}, phone);
    expect(later.module.guideWaits("tap")).toBe(false);
    expect(later.module.guideWaits("swipe")).toBe(true);
  });

  it("points at the way back for three starts of the app, even if nobody follows it", async () => {
    const phone = new Map<string, string>();
    const shown: boolean[] = [];
    for (let start = 0; start < 5; start++) {
      const { module } = await pretendApp(load, {}, phone);
      shown.push(module.guideWaits("entry"));
      if (shown[start]) {
        module.countEntry();
        module.countEntry();
        expect(module.guideWaits("entry"), "it stays for the whole of this start").toBe(true);
      }
    }
    expect(shown).toEqual([true, true, true, false, false]);
  });
});
