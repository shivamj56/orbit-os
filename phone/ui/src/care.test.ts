// "Look after the TV" (phone/SPEC.md): when it is offered, and the words for sizes and days.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { OLDER_PHONE, signedOut, type Status, type TvState } from "./bridge";
import { daysUp, sizeWords, storageLow } from "./ui/Care";
import { SettingsSheet } from "./ui/Sheets";

const held = vi.hoisted(() => ({ world: null as unknown }));
vi.mock("./store", async (original) => ({ ...(await original<typeof import("./store")>()), useWorld: () => held.world }));
vi.mock("./demo", async (original) => ({ ...(await original<typeof import("./demo")>()), useDemo: () => false }));

const TV = { name: "Family room", address: "192.168.1.20", port: 8090 };

function settings(state: Partial<TvState> | null, status: Partial<Status> = {}) {
  const now = { state: "connected", tv: TV, via: "wifi", error: null, ...status } as Status;
  held.world = { status: now, tv: state, settings: { haptics: true, volumeKeys: true, speed: 1, mode: "focus" }, account: signedOut(), phone: OLDER_PHONE, page: "remote" };
  return renderToStaticMarkup(createElement(SettingsSheet, { open: true, onClose: () => {}, status: now }));
}

describe("Look after the TV", () => {
  it("is offered for a TV whose Orbit Home can do it, while it answers", () => {
    expect(settings({ can: ["message", "care"] })).toContain("Look after the TV");
    // An older Orbit Home says nothing of the kind; a TV that does not answer cannot say how it is.
    expect(settings({})).not.toContain("Look after the TV");
    expect(settings({ can: ["care"] }, { state: "offline" })).not.toContain("Look after the TV");
    // Another make has no Orbit Home at all.
    expect(settings({ can: ["care"] }, { tv: { ...TV, kind: "lg", caps: ["keys"] } })).not.toContain("Look after the TV");
  });

  it("says sizes the way people do", () => {
    expect(sizeWords(377)).toBe("377 MB");
    expect(sizeWords(999)).toBe("999 MB");
    expect(sizeWords(1460)).toBe("1.4 GB");
    expect(sizeWords(5320)).toBe("5.2 GB");
    expect(sizeWords(-3)).toBe("0 MB");
  });

  it("warns of storage only when Android itself is about to", () => {
    expect(storageLow({ free: 480, total: 5320 })).toBe(true);
    expect(storageLow({ free: 900, total: 28_000 })).toBe(true);
    expect(storageLow({ free: 1460, total: 5320 })).toBe(false);
    expect(storageLow(undefined)).toBe(false);
  });

  it("counts whole days since the TV started", () => {
    expect(daysUp(23 * 60)).toBe(0);
    expect(daysUp(12 * 24 * 60 + 200)).toBe(12);
  });
});
