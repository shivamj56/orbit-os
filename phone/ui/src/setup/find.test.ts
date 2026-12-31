// Orbit Setup's Find and Developer mode with a TV Orbit OS cannot go on (phone/SPEC.md, "Every TV"). An LG has no
// developer options in its settings, so nobody may be sent to look for them there: it is offered as a remote instead.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SetupTvFound, TvRef } from "../bridge";
import { plainDigits, typedAddress } from "../keyboard";
import { pass, pretendApp, type Answers } from "../pretend-app";

const LG: TvRef = { name: "LG OLED", address: "192.168.1.30", port: 3001, kind: "lg", model: "OLED55C3PSA" };
/** The same TV as Orbit Setup's own scan sees it: a Google Cast device, which an Android TV is too. */
const LG_CAST: SetupTvFound = { name: "LG OLED", address: LG.address, model: null, orbit: false };
const GOOGLE_TV: SetupTvFound = { name: "Bedroom", address: "192.168.1.40", model: "BRAVIA 4K", orbit: false };

/** The flow as in the app, with what Flutter says to each op. */
async function app(answers: Answers) {
  const { module: flow, asked } = await pretendApp(() => import("./flow"), answers);
  return { flow, asked };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a TV Orbit OS cannot go on", () => {
  it("is listed apart from the Android TVs", async () => {
    const { flow } = await app({ setupScan: () => ({ tvs: [GOOGLE_TV], others: [LG] }) });
    flow.openSetup("install");
    flow.start();
    await pass();
    expect(flow.flowNow().scan.tvs.map((t) => t.name)).toEqual(["Bedroom"]);
    expect(flow.flowNow().scan.others).toEqual([LG]);
  });

  it("moves over when it was first taken for an Android TV by its Google Cast advert", async () => {
    let round = 0;
    const { flow } = await app({ setupScan: () => (++round === 1 ? { tvs: [LG_CAST], others: [] } : { tvs: [LG_CAST], others: [LG] }) });
    flow.openSetup("install");
    flow.start();
    await pass();
    expect(flow.flowNow().scan.tvs).toHaveLength(1);
    await pass(1200);
    expect(flow.flowNow().scan.tvs).toEqual([]);
    expect(flow.flowNow().scan.others).toEqual([LG]);
  });

  it("closes Setup and connects as that make when it is chosen", async () => {
    const { flow, asked } = await app({ setupScan: () => ({ tvs: [], others: [LG] }) });
    flow.openSetup("install");
    flow.start();
    await pass();
    flow.connectAsRemote(flow.flowNow().scan.others[0]);
    expect(flow.flowNow().open).toBe(false);
    expect(asked("connect").map((s) => s.args)).toEqual([{ address: LG.address, port: 3001, kind: "lg", name: "LG OLED", model: "OLED55C3PSA" }]);
    expect(asked("setupProbe")).toEqual([]);
  });

  it("never waits for developer mode when its make comes out only after it was chosen", async () => {
    const { flow, asked } = await app({
      setupScan: () => ({ tvs: [LG_CAST], others: [] }),
      setupProbe: () => ({ open: false }),
      setupMake: () => ({ other: LG }),
    });
    flow.openSetup("install");
    flow.start();
    await pass();
    flow.chooseTv(flow.flowNow().scan.tvs[0]);
    await pass();
    expect(asked("setupMake").map((s) => s.args)).toEqual([{ address: LG.address }]);
    expect(flow.flowNow().step).toBe("devmode");
    expect(flow.flowNow().other).toEqual(LG);
    const looks = asked("setupProbe").length;
    await pass(10_000);
    expect(asked("setupProbe")).toHaveLength(looks);
  });

  it("is known at once by an address typed for a TV on the list", async () => {
    const { flow, asked } = await app({ setupScan: () => ({ tvs: [], others: [LG] }) });
    flow.openSetup("install");
    flow.start();
    await pass();
    expect(flow.chooseAddress(LG.address)).toBeNull();
    expect(flow.flowNow().other).toEqual(LG);
    expect(asked("setupProbe")).toEqual([]);
  });

  it("does not follow the person to the next TV they choose", async () => {
    const { flow } = await app({ setupScan: () => ({ tvs: [GOOGLE_TV], others: [LG] }), setupProbe: () => ({ open: false }), setupMake: () => ({ other: null }) });
    flow.openSetup("install");
    flow.start();
    await pass();
    flow.chooseAddress(LG.address);
    flow.back();
    await pass();
    flow.chooseTv(flow.flowNow().scan.tvs[0]);
    await pass();
    expect(flow.flowNow().other).toBeNull();
  });
});

describe("an address typed by hand", () => {
  it("has dots, whatever the phone's keypad for numbers offers instead", () => {
    // A German or French keypad has a comma and no dot, an Arabic or Persian one its own digits and marks.
    for (const typed of ["192.168.1.20", "192,168,1,20", "١٩٢٫١٦٨٫١٫٢٠", "۱۹۲،۱۶۸،۱،۲۰"]) expect(typedAddress(typed)).toBe("192.168.1.20");
    expect(typedAddress("tv.local")).toBe("tv.local");
    expect(plainDigits("٤٧١١٠٨ a")).toBe("471108 a");
  });
});

describe("an Android TV", () => {
  it("keeps its developer mode guide, and goes on when the debugging connection opens", async () => {
    let on = false;
    const { flow } = await app({
      setupScan: () => ({ tvs: [GOOGLE_TV], others: [] }),
      setupProbe: () => ({ open: on }),
      setupMake: () => ({ other: null }),
    });
    flow.openSetup("install");
    flow.start();
    await pass();
    flow.chooseTv(flow.flowNow().scan.tvs[0]);
    await pass();
    expect(flow.flowNow().step).toBe("devmode");
    expect(flow.flowNow().other).toBeNull();
    on = true;
    await pass(2000);
    expect(flow.flowNow().step).toBe("allow");
  });
});
