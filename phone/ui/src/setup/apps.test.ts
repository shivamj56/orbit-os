// "Apps on the TV" (Settings › Look after the TV): which apps a person may switch on a TV that is set up, what goes to
// orbit-setup.sh as off.txt and on.txt, and the run from the list to the result, with the record kept for Undo.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SetupRecord, TvRef } from "../bridge";
import { pass, pretendApp, type Answers } from "../pretend-app";
import { catalog } from "./catalog";
import { appsRows, applyOutput, freshRun, runWentWell, whatStopped } from "./lines";
import { appChanges, appsOnTv, wantApp } from "./plan";

const ANALYTICS = "com.miui.tv.analytics";
const STATISTIC = "com.xiaomi.statistic";
const FEEDBACK = "com.google.android.feedback";
const STOCK = "com.google.android.apps.tv.launcherx";
const WRAITH = "com.google.android.tungsten.setupwraith";
const list = (enabled: string[], disabled: string[], undo: string[], model: string | null = "MiTV-AXFU0") =>
  appsOnTv({ catalog, enabled, disabled, undo, model }).flatMap((g) => g.items);

describe("the apps a person may switch", () => {
  it("are the catalog's that are on the TV, on or off", () => {
    expect(list([ANALYTICS, "com.netflix.ninja"], [STATISTIC], [`enable ${STATISTIC}`])).toEqual([
      { pkg: ANALYTICS, label: "Xiaomi analytics", on: true },
      { pkg: STATISTIC, label: "Xiaomi usage statistics", on: false },
    ]);
  });

  it("leave out an app that was off before Orbit, the home screen, and whatever is part of the system", () => {
    expect(list([ANALYTICS], [FEEDBACK], [])).toHaveLength(1);
    expect(list([STOCK, WRAITH, "com.android.systemui", "com.mitv.overseaservice"], [], [])).toEqual([]);
    expect(list([], [STOCK, WRAITH], [`enable ${STOCK}`, `enable ${WRAITH}`])).toEqual([]);
  });

  it("keep a pair that has to move together out of the list when one of the two may not move", () => {
    const paired = { ...catalog, models: { Test: { name: "Test", together: [[ANALYTICS, "com.mitv.overseaservice"], [STATISTIC, FEEDBACK]] } } };
    const items = appsOnTv({ catalog: paired, enabled: [ANALYTICS, "com.mitv.overseaservice", STATISTIC, FEEDBACK], disabled: [], undo: [], model: "Test" }).flatMap((g) => g.items.map((i) => i.pkg));
    expect(items).not.toContain(ANALYTICS);
    expect(items).toEqual(expect.arrayContaining([STATISTIC, FEEDBACK]));
    expect(wantApp({}, paired.models.Test.together, STATISTIC, false)).toEqual({ [STATISTIC]: false, [FEEDBACK]: false });
  });

  it("go to the TV only when they differ from how the TV is", () => {
    const groups = appsOnTv({ catalog, enabled: [ANALYTICS], disabled: [STATISTIC], undo: [`enable ${STATISTIC}`] });
    expect(appChanges(groups, {})).toEqual({ off: [], on: [] });
    expect(appChanges(groups, { [ANALYTICS]: false, [STATISTIC]: true })).toEqual({ off: [ANALYTICS], on: [STATISTIC] });
    // Switched and switched back: nothing to do.
    expect(appChanges(groups, { [ANALYTICS]: true, [STATISTIC]: false })).toEqual({ off: [], on: [] });
  });
});

describe("the run's rows", () => {
  const said = (...lines: string[]) => applyOutput(freshRun(), lines.join("\n"));

  it("show only what was asked for", () => {
    const run = said("@orbit step enable start", "@orbit step enable skip", "@orbit step disable start", `off ${ANALYTICS}`, `@orbit undo enable ${ANALYTICS}`, "@orbit step disable ok", "@orbit done ok", "@orbit-exit 0");
    expect(appsRows(run, 0, 1)).toEqual([{ key: "disable", text: "Switched off 1 app", state: "done" }]);
    expect(runWentWell(run)).toBe(true);
  });

  it("say how many would not go off, and that one did not come back on", () => {
    const some = said("@orbit step enable skip", "@orbit step disable ok 1 could not be switched off", "@orbit done ok", "@orbit-exit 0");
    expect(appsRows(some, 0, 3)[0].text).toBe("Switched off 2 of 3 apps");
    const none = said("@orbit step enable fail 1 could not be switched on", "@orbit step disable skip", "@orbit done ok", "@orbit-exit 0");
    expect(appsRows(none, 1, 0)).toEqual([{ key: "enable", text: "Some apps did not switch back on", state: "fail", detail: "1 could not be switched on" }]);
    expect(runWentWell(none)).toBe(false);
  });

  it("tell a script from before `apps` apart from one that stopped", () => {
    expect(whatStopped(said("usage: sh orbit-setup.sh install|name|switch stock", "@orbit-exit 2"), "apps")).toEqual({ text: "This copy of Orbit Setup cannot switch apps" });
    expect(whatStopped(said("@orbit step enable start", "@orbit-exit 137"), "apps")).toEqual({ text: "The change stopped before it finished" });
  });
});

describe("from the list to the result", () => {
  const TV: TvRef = { name: "Family room", address: "192.168.1.20", port: 8090 };
  const RECORD: SetupRecord = {
    address: TV.address, name: TV.name, model: "MiTV-AXFU0", at: 1, token: "0123456789abcdef0123456789abcdef",
    undo: [`home ${STOCK}/.MainActivity`, `enable ${STATISTIC}`], disabled: [STATISTIC], home: "orbit",
  };
  const DIR = "/data/local/tmp/orbit";

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** The flow opened for this TV, over a TV whose own record is `onTv`. */
  async function opened(onTv: string[], more: Answers = {}) {
    let enabled = [ANALYTICS, "com.netflix.ninja"];
    let disabled = [STATISTIC];
    const app = await pretendApp(() => import("./flow"), {
      setupProbe: () => ({ open: true }),
      setupConnect: () => ({ model: "MiTV-AXFU0", manufacturer: "Xiaomi", brand: "Xiaomi", device: "arctictale", sdk: 34, release: "14" }),
      setupRecord: (a: Record<string, unknown>) => ({ record: "record" in a ? a.record : RECORD }),
      setupShell: (a: Record<string, unknown>) => {
        const cmd = String(a.cmd);
        const lines = cmd.endsWith("-e") ? enabled.map((p) => `package:${p}`) : cmd.endsWith("-d") ? disabled.map((p) => `package:${p}`) : cmd.startsWith("cat ") ? onTv : [];
        return { out: lines.map((l) => `${l}\n`).join("") };
      },
      setupPush: () => ({ bytes: 1 }),
      setupRun: () => {
        enabled = [STATISTIC, "com.netflix.ninja"];
        disabled = [ANALYTICS];
        for (const line of ["@orbit step enable ok 1 switched on", `@orbit undo enable ${ANALYTICS}`, "@orbit step disable ok", "@orbit done ok"]) app.say("setupLine", { line });
        return { exit: 0 };
      },
      setupClose: () => ({}),
      ...more,
    });
    const flow = app.module;
    flow.openSetup("apps", TV);
    await pass();
    flow.chooseApps();
    await pass(1500);
    if (flow.flowNow().step === "devmode") await flow.itsOn();
    await pass(1500);
    flow.continueFromAllow();
    await pass();
    return { ...app, flow };
  }

  it("sends the two lists, runs the script, and keeps the longer record", async () => {
    const { flow, asked } = await opened(RECORD.undo);
    expect(flow.flowNow().step).toBe("choose");
    flow.setTvApp(ANALYTICS, false);
    flow.setTvApp(STATISTIC, true);
    flow.changeApps();
    await pass(2000);
    const pushed = Object.fromEntries(asked("setupPush").map((s) => [String(s.args.to).replace(`${DIR}/`, ""), s.args.text ?? s.args.asset]));
    expect(pushed).toEqual({ "orbit-setup.sh": "orbit-setup.sh", "off.txt": `${ANALYTICS}\n`, "on.txt": `${STATISTIC}\n` });
    expect(asked("setupRun").map((s) => s.args.cmd)).toEqual([`sh ${DIR}/orbit-setup.sh apps`]);
    expect(flow.flowNow().step).toBe("changed");
    const kept = asked("setupRecord").map((s) => s.args.record as SetupRecord | undefined).filter(Boolean).pop();
    expect(kept).toEqual({ ...RECORD, undo: [...RECORD.undo, `enable ${ANALYTICS}`], disabled: [STATISTIC, ANALYTICS] });
    // The list starts again from how the TV is now.
    expect(flow.flowNow().read.disabled).toEqual([ANALYTICS]);
    expect(flow.flowNow().apps.wanted).toEqual({});
  });

  it("gives a TV that lost its record this phone's copy first", async () => {
    const { flow, asked } = await opened([]);
    flow.setTvApp(STATISTIC, true);
    flow.changeApps();
    await pass(2000);
    const undo = asked("setupPush").find((s) => s.args.to === `${DIR}/undo.txt`);
    expect(undo?.args.text).toBe(RECORD.undo.map((l) => `${l}\n`).join(""));
  });

  /** The TV's answers over a connection that closes while it is read, until the TV is connected to once more. */
  function lostOnce() {
    let connects = 0;
    return {
      setupConnect: () => {
        connects++;
        return { model: "MiTV-AXFU0", manufacturer: "Xiaomi", brand: "Xiaomi", device: "arctictale", sdk: 34, release: "14" };
      },
      setupShell: (a: Record<string, unknown>) => (connects < 2 ? new Error("The connection to the TV closed.") : { out: String(a.cmd).endsWith("-e") ? `package:${ANALYTICS}\n` : "" }),
    };
  }

  it("connects again when the connection went while the TV was read", async () => {
    // `opened` presses Continue once already: that is the "Try again" of a reading that failed.
    const { flow, asked } = await opened(RECORD.undo, lostOnce());
    await pass(500);
    expect(asked("setupConnect")).toHaveLength(2);
    expect(flow.flowNow()).toMatchObject({ step: "allow", continuing: false, conn: { state: "connected" }, read: { state: "done", enabled: [ANALYTICS] } });
    flow.continueFromAllow();
    expect(flow.flowNow().step).toBe("choose");
  });

  it("does so for a backup too", async () => {
    const { module: flow, asked } = await pretendApp(() => import("./flow"), {
      setupProbe: () => ({ open: true }),
      setupRecord: () => ({ record: null }),
      setupClose: () => ({}),
      ...lostOnce(),
    });
    flow.openSetup("backup", TV);
    await pass();
    flow.readTvForBackup();
    await pass(1500);
    flow.continueFromAllow();
    await pass(500);
    expect(flow.flowNow()).toMatchObject({ step: "allow", continuing: false, read: { state: "failed" } });
    flow.continueFromAllow();
    await pass(500);
    expect(asked("setupConnect")).toHaveLength(2);
    flow.continueFromAllow();
    await pass(500);
    expect(flow.flowNow()).toMatchObject({ step: "backup", read: { state: "done" } });
  });

  it("only reads once more when the connection is still there", async () => {
    let reads = 0;
    const { flow, asked } = await opened(RECORD.undo, { setupShell: (a) => ({ out: String(a.cmd).endsWith("-e") && ++reads > 1 ? `package:${ANALYTICS}\n` : "" }) });
    await pass(500);
    expect(asked("setupConnect")).toHaveLength(1);
    expect(flow.flowNow().step).toBe("choose");
  });

  it("does nothing when nothing changed", async () => {
    const { flow, asked } = await opened(RECORD.undo);
    flow.changeApps();
    await pass();
    expect(flow.flowNow().step).toBe("choose");
    expect(asked("setupRun")).toEqual([]);
  });
});
