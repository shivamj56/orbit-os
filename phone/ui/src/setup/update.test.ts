// "Update Orbit on this TV": when it is offered, and its run to the end. (That TV_BUILD is the launcher's own version is
// checked by tests/test_versions.py.)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TvRef } from "../bridge";
import { pass, pretendApp, type Answers } from "../pretend-app";
import { TV_BUILD } from "./build";
import { tvIsOlder, updateFrom } from "./flow";
import { applyOutput, freshRun, runWentWell, updateRows, whatStopped } from "./lines";

const said = (...lines: string[]) => applyOutput(freshRun(), lines.join("\n"));

describe("the version this app brings", () => {
  it("is offered to a TV with an older one, or one too old to say", () => {
    expect(tvIsOlder({ build: TV_BUILD - 1 })).toBe(true);
    expect(tvIsOlder({})).toBe(true);
    expect(tvIsOlder({ build: TV_BUILD })).toBe(false);
    // Another phone brought a newer one: this one leaves it alone.
    expect(tvIsOlder({ build: TV_BUILD + 1 })).toBe(false);
    // Nothing is known of a TV that has not answered yet.
    expect(tvIsOlder(null)).toBe(false);
  });
});

describe("who brings it", () => {
  it("is this phone, or the TV's own app store where Orbit Home came from there", () => {
    expect(updateFrom({ build: TV_BUILD - 1 })).toBe("phone");
    expect(updateFrom({ build: TV_BUILD - 1, store: true })).toBe("store");
    expect(updateFrom({ build: TV_BUILD, store: true })).toBe(null);
    expect(updateFrom(null)).toBe(null);
  });
});

describe("the update's lines", () => {
  it("are three rows, and a part the TV does not have is passed by", () => {
    const run = said("@orbit step check start", "@orbit step check ok", "@orbit step home start", "@orbit step home ok", "@orbit step helper skip", "@orbit step live skip", "@orbit done ok", "@orbit-exit 0");
    expect(updateRows(run)).toEqual([
      { key: "home", text: "Updated Orbit Home", state: "done" },
      { key: "helper", text: "The remote helper stays off, as it was", state: "skipped" },
      { key: "live", text: "Orbit Live TV is not on this TV", state: "skipped" },
    ]);
    expect(runWentWell(run)).toBe(true);
  });

  it("say what stopped", () => {
    const run = said("@orbit step check ok", "@orbit step home start", "pm install dev.shiv.orbit.home: Failure [INSTALL_FAILED_INSUFFICIENT_STORAGE]", "@orbit step home fail Orbit Home did not install", "@orbit done fail Orbit Home did not install; the one on the TV stays", "@orbit-exit 1");
    expect(whatStopped(run, "update").text).toBe("Orbit Home did not install");
    expect(whatStopped(said("usage: sh orbit-setup.sh install|name", "@orbit-exit 2"), "update").text).toBe("This copy of Orbit Setup cannot update a TV");
  });
});

describe("the run", () => {
  const TV: TvRef = { name: "Family room", address: "192.168.1.20", port: 8090 };
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function opened(run: (say: (line: string) => void) => { exit: number }, more: Answers = {}) {
    const app = await pretendApp(() => import("./flow"), {
      setupProbe: () => ({ open: true }),
      setupConnect: () => ({ model: "MiTV-AXFU0", manufacturer: "Xiaomi", brand: "Xiaomi", device: "arctictale", sdk: 34, release: "14" }),
      setupRecord: () => ({ record: null }),
      setupShell: () => ({ out: "" }),
      setupPush: () => ({ bytes: 1 }),
      setupRun: () => run((line) => app.say("setupLine", { line })),
      setupClose: () => ({}),
      ...more,
    });
    const flow = app.module;
    flow.openSetup("update", TV);
    await pass();
    flow.startUpdate();
    await pass(1500);
    if (flow.flowNow().step === "devmode") await flow.itsOn();
    await pass(1500);
    flow.continueFromAllow();
    await pass(2000);
    return { ...app, flow };
  }

  it("brings the script and both apps, changes nothing else, and closes developer mode at the end", async () => {
    const { flow, asked } = await opened((say) => {
      for (const line of ["@orbit step check ok", "@orbit step home ok", "@orbit step helper ok", "@orbit step live ok", "@orbit done ok"]) say(line);
      return { exit: 0 };
    });
    expect(asked("setupPush").map((s) => s.args.asset)).toEqual(["orbit-setup.sh", "orbit-home.apk", "orbit-live.apk"]);
    expect(asked("setupRun").map((s) => s.args.cmd)).toEqual(["sh /data/local/tmp/orbit/orbit-setup.sh update"]);
    expect(flow.flowNow().step).toBe("updated");
    // The record of how the TV was is the setup's, not this one's.
    expect(asked("setupRecord").every((s) => !("record" in s.args))).toBe(true);
    await flow.finishUpdate();
    await pass();
    expect(asked("setupShell").map((s) => s.args.cmd)).toContain("settings put global adb_enabled 0");
    expect(flow.flowNow().open).toBe(false);
  });

  it("leaves developer mode as it is after a run that stopped", async () => {
    const { flow, asked } = await opened((say) => {
      for (const line of ["@orbit step check ok", "@orbit step home fail Orbit Home did not install", "@orbit done fail Orbit Home did not install; the one on the TV stays"]) say(line);
      return { exit: 1 };
    });
    expect(flow.flowNow().step).toBe("updated");
    await flow.finishUpdate();
    await pass();
    expect(asked("setupShell").map((s) => s.args.cmd)).not.toContain("settings put global adb_enabled 0");
  });
});
