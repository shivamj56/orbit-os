// Setting a Google TV up from its own app store, without developer mode (phone/SPEC.md, "Without developer mode").
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SetupTvFound } from "../bridge";
import { draw, pass, pretendApp, screens, type Answers } from "../pretend-app";

const TV: SetupTvFound = { name: "Bedroom", address: "192.168.1.40", model: "BRAVIA 4K", orbit: false, android: true };

async function atDevMode(answers: Answers, tv: SetupTvFound = TV) {
  const { module: flow, asked } = await pretendApp(() => import("./flow"), {
    setupProbe: () => ({ open: false }),
    setupMake: () => ({ other: null }),
    setupRecord: () => ({ record: null }),
    ...answers,
  });
  flow.openSetup("install");
  flow.start();
  await pass();
  flow.chooseTv(tv);
  await pass();
  return { flow, asked };
}

// Each app starts with every screen read anew, which takes seconds on a busy computer. The tests' own time is a pretend one.
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the way without developer mode", () => {
  it("is offered only once the TV app is in the store", async () => {
    const there = await atDevMode({ storeHasOrbit: () => ({ there: true }) });
    expect(there.flow.flowNow().step).toBe("devmode");
    expect(there.flow.flowNow().store.there).toBe(true);
    const not = await atDevMode({ storeHasOrbit: () => ({ there: false }) });
    expect(not.flow.flowNow().store.there).toBe(false);
  });

  it("is not offered by an app that does not know the question, nor for a TV that has Orbit OS", async () => {
    const older = await atDevMode({});
    await pass(9500);
    expect(older.flow.flowNow().store.there).toBe(false);
    const orbit = await atDevMode({ storeHasOrbit: () => ({ there: true }) }, { ...TV, orbit: true });
    expect(orbit.asked("storeHasOrbit")).toEqual([]);
    expect(orbit.flow.flowNow().store.there).toBe(false);
  });

  it("waits for Orbit's own door on the TV, then pairs as any phone does", async () => {
    let looks = 0;
    const { flow, asked } = await atDevMode({
      storeHasOrbit: () => ({ there: true }),
      setupProbe: (a) => ({ open: a.port === 8090 && ++looks >= 3 }),
    });
    flow.setUpOnTheTv();
    await pass();
    expect(flow.flowNow().step).toBe("store");
    expect(flow.flowNow().store.up).toBe(false);
    await pass(5000);
    expect(flow.flowNow().store.up).toBe(true);
    // A moment to read it, then Setup closes and the phone asks this TV for its code.
    await pass(1700);
    expect(flow.flowNow().open).toBe(false);
    expect(asked("connect").map((s) => s.args)).toEqual([{ address: TV.address, port: 8090 }]);
    // Nothing went through the TV's debugging connection.
    expect(asked("setupConnect")).toEqual([]);
    expect(asked("setupPush")).toEqual([]);
  });

  it("says that Orbit's remote needs Android 13 there, and has a way on as a plain remote", async () => {
    // An older Android never opens the door, and nothing says so from outside.
    const { module, asked } = await pretendApp(
      async () => {
        screens();
        return { ...(await import("./flow")), ...(await import("../ui/setup/Store")), ...(await import("../store")) };
      },
      { setupProbe: () => ({ open: false }), setupMake: () => ({ other: null }), storeHasOrbit: () => ({ there: true }) },
    );
    module.startWorld();
    module.openSetup("install");
    module.start();
    await pass();
    module.chooseTv(TV);
    module.setUpOnTheTv();
    await pass();
    expect(draw(module.StoreScreen)).toContain("Orbit&#x27;s full remote on this phone needs Android 13 on the TV.");
    expect(draw(module.StoreScreen)).toContain("Connect to Bedroom");
    module.connectThroughGoogle();
    expect(module.flowNow().open).toBe(false);
    expect(asked("connect").map((s) => s.args)).toEqual([{ address: TV.address, port: 6466, kind: "androidtv", name: "Bedroom", model: "BRAVIA 4K" }]);
  });

  it("is followed by the whole developer mode guide: a TV that was set up on itself never had it on", async () => {
    // What each kind of TV with Orbit OS on it said the last time it was connected.
    const guide = async (can: string[]) => {
      const { module, say } = await pretendApp(
        async () => {
          screens();
          return { ...(await import("./flow")), ...(await import("../ui/setup/Setup")), ...(await import("../store")) };
        },
        { setupProbe: () => ({ open: false }), storeHasOrbit: () => ({ there: true }) },
      );
      module.startWorld();
      say("status", { state: "connected", tv: { name: TV.name, address: TV.address, port: 8090 }, via: "wifi" });
      say("tvstate", { can });
      module.openSetup("install");
      module.start();
      await pass();
      module.chooseTv({ ...TV, orbit: true });
      await pass();
      return draw(module.Setup);
    };
    const self = await guide(["message", "self"]);
    expect(self).toContain("Turn on developer mode");
    expect(self).toContain("press OK seven times");
    expect(self).not.toContain("Set it up without developer mode");
    const before = await guide(["message"]);
    expect(before).toContain("Orbit needs the same door it used to set the TV up.");
    expect(before).not.toContain("Turn on developer mode");
  });

  it("stops looking when the person goes back", async () => {
    const { flow, asked } = await atDevMode({ storeHasOrbit: () => ({ there: true }) });
    flow.setUpOnTheTv();
    await pass();
    flow.back();
    expect(flow.flowNow().step).toBe("devmode");
    const door = () => asked("setupProbe").filter((s) => s.args.port === 8090).length;
    const before = door();
    expect(before).toBeGreaterThan(0);
    await pass(10_000);
    expect(door()).toBe(before);
    expect(asked("connect")).toEqual([]);
  });
});
