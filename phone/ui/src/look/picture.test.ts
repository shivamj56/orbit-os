// "Make Home yours" (phone/SPEC.md, "Home's look"): which part of a photo fills the TV, and its way there in pieces.
import { afterEach, describe, expect, it, vi } from "vitest";
import { pretendApp } from "../pretend-app";
import { FULL, moved, PIECE, shownPart, WHOLE } from "./picture";
import { rgba, SKIES } from "./skies";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the part of a photo the TV shows", () => {
  it("is always 16:9 and inside the photo: the middle of it at first", () => {
    expect(shownPart(4000, 3000, WHOLE)).toEqual({ x: 0, y: 375, w: 4000, h: 2250 });
    expect(shownPart(3000, 4000, WHOLE)).toEqual({ x: 0, y: 1156.25, w: 3000, h: 1687.5 });
    expect(shownPart(8000, 2000, WHOLE)).toMatchObject({ y: 0, h: 2000 });
    for (const [w, h] of [[1920, 1080], [900, 1600], [2560, 700]]) {
      for (const near of [1, 1.7, 9]) {
        const part = shownPart(w, h, { near, x: 0.97, y: 0.02 });
        expect(part.w / part.h).toBeCloseTo(FULL.w / FULL.h, 6);
        expect(part.x).toBeGreaterThanOrEqual(0);
        expect(part.y).toBeGreaterThanOrEqual(0);
        expect(part.x + part.w).toBeLessThanOrEqual(w + 1e-6);
        expect(part.y + part.h).toBeLessThanOrEqual(h + 1e-6);
      }
    }
  });

  it("follows the finger, stops at the photo's edge, and comes straight back from there", () => {
    const closer = { ...WHOLE, near: 2 };
    const right = moved(1920, 1080, closer, 0.25, 0);
    expect(shownPart(1920, 1080, right).x).toBeCloseTo(480 - 0.25 * 960);
    const far = moved(1920, 1080, closer, 5, 0);
    expect(shownPart(1920, 1080, far).x).toBe(0);
    expect(shownPart(1920, 1080, moved(1920, 1080, far, -0.1, 0)).x).toBeCloseTo(96);
    // All of a 16:9 photo is on screen: there is nowhere to move it.
    expect(moved(1920, 1080, WHOLE, 0.4, 0.4)).toEqual(WHOLE);
  });
});

describe("a picture on its way", () => {
  it("goes in pieces the TV's door takes, in order, under one name", async () => {
    const { module, asked } = await pretendApp(() => import("./picture"), { wallpaper: (a) => ({ got: Number(a.part) + 1 }) });
    const bytes = new Uint8Array(PIECE * 2 + 10).map((_, i) => i % 251);
    const way: number[] = [];
    await module.sendPicture(bytes, (part) => way.push(part));
    const sent = asked("wallpaper").map((s) => s.args as { id: string; part: number; of: number; data: string });
    expect(sent.map((s) => [s.part, s.of])).toEqual([[0, 3], [1, 3], [2, 3]]);
    expect(new Set(sent.map((s) => s.id)).size).toBe(1);
    expect(sent[0].id).toMatch(/^[a-z0-9]{4,32}$/);
    // With the rest of the request it stays under the door's 64 KB.
    expect(Math.max(...sent.map((s) => s.data.length))).toBeLessThan(62 * 1024);
    expect(sent.map((s) => atob(s.data)).join("")).toBe(String.fromCharCode(...bytes.slice(0, 1000)) + [...bytes.slice(1000)].map((b) => String.fromCharCode(b)).join(""));
    expect(way.pop()).toBe(1);
  });
});

describe("Orbit's own skies", () => {
  it("have a place and a name each, and colours a canvas takes", () => {
    expect(new Set(SKIES.map((s) => s.id)).size).toBe(SKIES.length);
    for (const sky of SKIES) {
      expect(sky.air[0][0]).toBe(0);
      expect(sky.air[sky.air.length - 1][0]).toBe(1);
      for (const colour of [...sky.air.map((a) => a[1]), ...sky.lights.map((l) => l[3]), ...sky.hills.map((l) => l[2])]) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(rgba("#74d1ff", 0.4)).toBe("rgba(116,209,255,0.4)");
  });
});
