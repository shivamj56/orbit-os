// For tests: the page inside a pretend Orbit app. What Flutter would say to each op is given; everything asked is kept.
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { vi } from "vitest";

interface Sent {
  id: number;
  op: string;
  args: Record<string, unknown>;
}

/** What Flutter replies to each op (nothing for one that is left out; an Error is its "no"). */
export type Answers = Record<string, (args: Record<string, unknown>) => unknown>;

/**
 * Loads a module of the page fresh, as at a start of the app. `storage` is the phone's own: give the same one again for
 * a later start.
 */
export async function pretendApp<T>(load: () => Promise<T>, answers: Answers = {}, storage = new Map<string, string>()) {
  const sent: Sent[] = [];
  const page: Record<string, unknown> = {
    OrbitNative: {
      postMessage: (text: string) => {
        const m = JSON.parse(text) as Sent;
        sent.push(m);
        const answer = answers[m.op];
        if (!answer || !m.id) return;
        const receive = page.orbitReceive as (m: unknown) => void;
        queueMicrotask(() => {
          const said = answer(m.args);
          receive(said instanceof Error ? { id: m.id, ok: false, error: said.message } : { id: m.id, ok: true, data: said });
        });
      },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout: (f: () => void, ms: number) => setTimeout(f, ms),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    setInterval: (f: () => void, ms: number) => setInterval(f, ms),
    clearInterval: (id: ReturnType<typeof setInterval>) => clearInterval(id),
  };
  vi.stubGlobal("window", page);
  vi.stubGlobal("location", { search: "" });
  vi.stubGlobal("history", { state: null, pushState: () => {}, back: () => {} });
  vi.stubGlobal("localStorage", { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) });
  // What an earlier app's `screens` put in place would else stay, with that app's own stores.
  vi.doUnmock("./store");
  vi.doUnmock("./setup/flow");
  vi.resetModules();
  const module = await load();
  return {
    module,
    asked: (op: string) => sent.filter((s) => s.op === op),
    /** An event from the app, as Flutter sends one. */
    say: (event: string, data: unknown) => (page.orbitReceive as (m: unknown) => void)({ event, data }),
  };
}

/**
 * For a `load` that brings screens to draw(), first thing in it: they then read the page's stores as they are at that
 * moment (a hook that subscribes has nothing to say to a server).
 */
export function screens() {
  vi.doMock("./store", async (original) => {
    const store = await original<typeof import("./store")>();
    return { ...store, useWorld: store.worldNow };
  });
  vi.doMock("./setup/flow", async (original) => {
    const flow = await original<typeof import("./setup/flow")>();
    return { ...flow, useSetup: flow.flowNow };
  });
}

/** A screen as it reads now, as HTML: drawn as a server would, there is no DOM here. */
export const draw = (screen: ComponentType) => renderToStaticMarkup(createElement(screen));

/** Lets the answers in hand arrive, and `ms` of the page's timers pass. */
export const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
