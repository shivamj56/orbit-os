// "Kids' time" (phone/SPEC.md): lengths in words, and what the remote says while a time runs or the TV is locked.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KidsPill, lengthWords, SleepingPlanet } from "./ui/Kids";

const pill = (left: number | null, over: string | null) => renderToStaticMarkup(createElement(KidsPill, { left, over, onPress: () => {} }));

describe("Kids' time", () => {
  it("says a length of time as people do", () => {
    expect(lengthWords(0)).toBe("0 min");
    expect(lengthWords(45)).toBe("45 min");
    expect(lengthWords(60)).toBe("1 hour");
    expect(lengthWords(120)).toBe("2 hours");
    expect(lengthWords(95)).toBe("1 h 35 min");
  });

  it("shows on the remote only while there is something to say", () => {
    expect(pill(null, null)).toBe("");
    expect(pill(23, null)).toContain("Kids&#x27; time: 23 min left");
    expect(pill(0, "daily")).toContain("The TV is asleep. Give more time");
    // At night nothing is "left", and the TV is locked all the same.
    expect(pill(null, "night")).toContain("The TV is asleep");
  });

  it("has the TV's planet, asleep or awake", () => {
    const asleep = renderToStaticMarkup(createElement(SleepingPlanet, { awake: false }));
    const awake = renderToStaticMarkup(createElement(SleepingPlanet, { awake: true }));
    expect(asleep).toContain(">z<");
    expect(awake).not.toContain(">z<");
  });
});
