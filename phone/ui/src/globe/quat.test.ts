import { describe, expect, it } from "vitest";
import { identity, inverseMat3, rolled, type Quat } from "./quat";

const length = (q: Quat) => Math.hypot(...q);

describe("rolling the globe", () => {
  it("turns with the finger, by the surface's own length, and stays a rotation", () => {
    // A quarter turn to the right: the surface moves by a quarter of the way around.
    const q = rolled(identity(), (Math.PI / 2) * 100, 0, 100);
    expect(q[1]).toBeCloseTo(Math.SQRT1_2);
    expect(q[3]).toBeCloseTo(Math.SQRT1_2);
    let round = identity();
    for (let i = 0; i < 1000; i++) round = rolled(round, 3, -7, 120);
    expect(length(round)).toBeCloseTo(1);
  });

  it("with no room on the page (radius 0) it waits, and rolls on when there is room again", () => {
    const before = rolled(identity(), 10, 4, 120);
    for (const none of [0, -1, NaN]) expect(rolled(before, 12, 0, none)).toBe(before);
    const after = rolled(before, 12, 0, 120);
    expect(after.every(Number.isFinite)).toBe(true);
    expect([...inverseMat3(after, new Float32Array(9))].every(Number.isFinite)).toBe(true);
  });

  it("a finger that did not move turns nothing", () => {
    const q = identity();
    expect(rolled(q, 0, 0, 120)).toBe(q);
  });
});
