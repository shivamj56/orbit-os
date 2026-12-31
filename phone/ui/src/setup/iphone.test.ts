// Orbit Setup from an iPhone: that app carries no Orbit Live TV (App Review asks for the right to every channel an app
// brings), so none is sent, planned or promised. From an Android phone it is part of the setup, as before.
// The same whole run on a TV from before Android 13, which opens no door for the phone, and one that the TV's check stops.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TvRef } from "../bridge";
import { draw, pass, pretendApp, screens } from "../pretend-app";
import { applyOutput, freshRun, installRows, updateRows } from "./lines";

const TV: TvRef = { name: "Family room", address: "192.168.1.20", port: 8090 };
const IPHONE = { platform: "ios", volumeKeys: false, signIn: ["apple", "google"], quick: [], voice: "page", liveTv: false };
const ANDROID = { platform: "android", volumeKeys: true, signIn: ["google"], quick: [], voice: "system", liveTv: true };

// Each app starts with every screen read anew, which takes seconds on a busy computer. The tests' own time is a pretend one.
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const SAID = ["@orbit step check ok", "@orbit step home ok", "@orbit step helper ok", "@orbit step name skip", "@orbit step pair ok", "@orbit done ok"];

/** A whole setup of a TV without anything to ask about, from the welcome to the last screen. */
async function setUp(phone: object, { android = [34, "14"] as [number | null, string], status = null as object | null, said = SAID } = {}) {
  const app = await pretendApp(
    async () => {
      screens();
      const { startWorld } = await import("../store");
      startWorld();
      return { ...(await import("./flow")), ...(await import("../ui/setup/Install")), ...(await import("../ui/setup/Choices")) };
    },
    {
      hello: () => status ?? { state: "searching", tv: null, found: [] },
      phone: () => phone,
      setupProbe: () => ({ open: true }),
      setupConnect: () => ({ model: "BRAVIA 4K", manufacturer: "Sony", brand: "Sony", device: "bravia", sdk: android[0], release: android[1] }),
      setupRecord: () => ({ record: null }),
      setupShell: (args) => ({ out: String(args.cmd).includes("-e") ? "package:android\npackage:com.netflix.ninja\n" : "" }),
      setupPush: () => ({ bytes: 1 }),
      setupRun: () => {
        for (const line of said) app.say("setupLine", { line });
        return { exit: 0 };
      },
      setupClose: () => ({}),
    },
  );
  const flow = app.module;
  await pass();
  flow.openSetup("install");
  flow.start();
  await pass();
  flow.chooseTv({ ...TV, model: "BRAVIA 4K", orbit: false } as never);
  await pass(2000);
  if (flow.flowNow().step === "devmode") await flow.itsOn();
  await pass(2000);
  flow.continueFromAllow();
  await pass(500);
  flow.seePlan();
  const planned = draw(flow.PlanScreen);
  flow.install();
  await pass(1000);
  const ran = draw(flow.Installing);
  await pass(1000);
  const pushed = app.asked("setupPush").map((s) => s.args);
  return {
    flow,
    asked: app.asked,
    planned,
    ran,
    assets: pushed.filter((a) => a.asset).map((a) => a.asset),
    plan: String(pushed.find((a) => String(a.to).endsWith("/plan.txt"))?.text),
  };
}

describe("a setup", () => {
  it("sends no Orbit Live TV from an iPhone, and its plan says so to the script", async () => {
    const { assets, plan } = await setUp(IPHONE);
    expect(assets).toEqual(["orbit-setup.sh", "orbit-undo.sh", "orbit-home.apk"]);
    expect(plan).toContain("home=1\nlive=0\n");
  });

  it("sends it from an Android phone, as before", async () => {
    const { assets, plan } = await setUp(ANDROID);
    expect(assets).toEqual(["orbit-setup.sh", "orbit-undo.sh", "orbit-home.apk", "orbit-live.apk"]);
    expect(plan).toContain("home=1\nlive=1\n");
  });
});

describe("a TV from before Android 13", () => {
  const OLD = { android: [31, "12"] as [number, string] };
  const NEEDS = "Orbit&#x27;s full remote on this phone needs Android 13 on the TV.";
  const ops = (asked: (op: string) => unknown[]) => ["setupAdopt", "connect", "forget"].flatMap((op) => asked(op).map(() => op));

  it("is told so on the plan, before anything changes, and gets the same setup", async () => {
    const old = await setUp(ANDROID, OLD);
    expect(old.planned).toContain("This TV has Android 12.");
    expect(old.planned).toContain(NEEDS);
    const now = await setUp(ANDROID);
    expect(now.planned).not.toContain("This TV has Android");
    expect(now.planned).not.toContain(NEEDS);
    expect(old.assets).toEqual(now.assets);
    expect(old.plan).toBe(now.plan);
    // One that does not say which Android it has is treated as before.
    expect((await setUp(ANDROID, { android: [null, ""] })).planned).not.toContain(NEEDS);
  });

  it("ends with Orbit OS on it, and never sends the phone to look for a door that is not there", async () => {
    const { flow, asked, ran } = await setUp(ANDROID, OLD);
    expect(ran).toContain("Orbit Home is the home screen");
    for (const not of ["Paired this phone", "Pairing this phone", "Adding your name"]) expect(ran).not.toContain(not);
    expect(flow.flowNow().step).toBe("you");
    flow.skipName();
    const ready = draw(flow.Ready);
    expect(ready).toContain("Orbit OS is on the TV.");
    for (const not of ["this phone is its remote", "Open the remote", "Control Center"]) expect(ready).not.toContain(not);
    expect(ready).toContain(">Done<");
    expect(ready).toContain("Undo everything on this TV");
    flow.openRemote();
    await pass(50_000);
    expect(flow.flowNow().open).toBe(false);
    expect(ops(asked)).toEqual([]);
  });

  it("keeps the phone's link through Google's own remote", async () => {
    const google = { state: "connected", via: "wifi", tv: { ...TV, port: 6466, kind: "androidtv" } };
    const { flow, asked } = await setUp(ANDROID, { ...OLD, status: google });
    flow.skipName();
    expect(draw(flow.Ready)).toContain("Open the remote");
    flow.openRemote();
    await pass(50_000);
    expect(ops(asked)).toEqual([]);
  });

  it("is any other TV's opposite: from 13 on the phone becomes the remote", async () => {
    const { flow, asked, ran } = await setUp(ANDROID, { android: [33, "13"] });
    expect(ran).toContain("Paired this phone");
    flow.skipName();
    for (const words of ["and this phone is its remote", "Open the remote", "Control Center"]) expect(draw(flow.Ready)).toContain(words);
    expect(asked("setupAdopt").map((s) => s.args)).toMatchObject([{ address: TV.address, port: 8090 }]);
  });
});

describe("a setup that the TV's check stops", () => {
  // One of orbit-setup.sh's sentences, as long as they come: what is the matter, and what to do about it.
  const WHY = "The TV could lose its Wi-Fi during this. On the TV, in Settings under Network & Internet, forget the saved Wi-Fi networks and join yours again, or connect the TV by cable. Then try again.";
  // With the last word, as the script says it now; with the step too; and before the first step (no room on the TV).
  const WAYS = [
    ["@orbit step check start", "@orbit step check fail", `@orbit done fail ${WHY}`],
    ["@orbit step check start", `@orbit step check fail ${WHY}`, `@orbit done fail ${WHY}`],
    [`@orbit done fail ${WHY}`],
  ];

  it.each(WAYS)("says in full what is the matter, that nothing changed, and lets the person try again", async (...said) => {
    const { flow, asked } = await setUp(ANDROID, { said });
    expect(flow.flowNow().step).toBe("failed");
    const html = draw(flow.Failed);
    expect(html).toContain(`>${WHY.replace(/&/g, "&amp;").replace(/Wi-Fi/g, "Wi-\u2060Fi")}</p>`);
    expect(html.slice(html.indexOf("What stopped"), html.indexOf("</p>", html.indexOf("What stopped")))).not.toMatch(/truncate|line-clamp/);
    expect(html).toContain("Family room. Nothing has changed on the TV yet.");
    for (const not of ["The TV did not pass the check", "The TV said", "Put back what changed"]) expect(html).not.toContain(not);
    expect(html).toContain("Try again");
    expect(asked("setupAdopt")).toEqual([]);
    flow.tryAgain();
    await pass(2000);
    expect(asked("setupRun")).toHaveLength(2);
  });

  it("leads to the phone as a remote on a TV that would stop every time", async () => {
    const never = "This TV always goes back to its own home screen, so Orbit Home cannot take its place. Choose the TV on Orbit's first screen to use your phone as its remote.";
    const { flow } = await setUp(ANDROID, { said: ["@orbit step check start", "@orbit step check fail", `@orbit done fail ${never}`] });
    const html = draw(flow.Failed);
    expect(html).toContain("This TV always goes back to its own home screen");
    expect(html).toContain("Connect to Family room");
    expect(html).not.toContain("Try again");
  });

  it("still offers to put back what an earlier run had changed", async () => {
    const { flow } = await setUp(ANDROID, { said: ["@orbit undo enable com.miui.tv.analytics", ...WAYS[0]] });
    const html = draw(flow.Failed);
    expect(html).toContain("Nothing has changed on the TV yet. Some apps were already switched off");
    expect(html).toContain("Put back what changed");
  });

  it("is told apart from a run that stopped later", async () => {
    const { flow } = await setUp(ANDROID, { said: ["@orbit step check ok", "@orbit step home fail Orbit Home did not start", "@orbit done fail Orbit Home did not start"] });
    const html = draw(flow.Failed);
    expect(html).toContain("Nothing is broken: Family room still has its own home screen.");
    expect(html).toContain("The TV said: Orbit Home did not start");
  });
});

describe("the words on an iPhone", () => {
  const run = applyOutput(freshRun(), ["@orbit step check ok", "@orbit step home ok", "@orbit step helper ok", "@orbit step live skip", "@orbit done ok"].join("\n"));

  it("list no step for it, in a setup or an update", () => {
    expect(installRows(run, 4, false).map((r) => r.key)).toEqual(["record", "disable", "home", "helper", "pair"]);
    expect(updateRows(run, false).map((r) => r.key)).toEqual(["home", "helper"]);
  });

  it("promise none when the home screen changes", async () => {
    const { switchWords } = await import("../ui/setup/Switch");
    for (const to of ["stock", "orbit"] as const) {
      for (const name of ["your TV", "Family room"]) {
        expect(Object.values(switchWords(to, name, false)).join(" ")).not.toMatch(/live tv/i);
        expect(Object.values(switchWords(to, name, true)).join(" ")).toMatch(/live tv/i);
      }
    }
  });
});
