import { describe, expect, it } from "vitest";
import { cricketHere, cricketOffered, follows, IPL, NATIONS, TEAMS_MOST, toggled } from "./cricket";

describe("the cricket score", () => {
  it("is offered where people follow cricket, and not on an iPhone yet", () => {
    for (const zone of ["Asia/Kolkata", "Asia/Calcutta", "Asia/Karachi", "Australia/Sydney", "Europe/London", "America/Jamaica"]) expect(cricketHere(zone)).toBe(true);
    for (const zone of ["America/New_York", "Europe/Berlin", "Asia/Tokyo", ""]) expect(cricketHere(zone)).toBe(false);
    expect(cricketOffered({ platform: "android" }, "Asia/Kolkata")).toBe(true);
    expect(cricketOffered({ platform: "ios" }, "Asia/Kolkata")).toBe(false);
  });

  it("keeps the chosen teams, whatever the case of their names", () => {
    expect(toggled([], "India")).toEqual(["India"]);
    expect(toggled(["India", "Nepal"], "india")).toEqual(["Nepal"]);
    expect(follows(["India"], "INDIA ")).toBe(true);
    expect(follows(["India"], "India Women")).toBe(false);
    const all = [...NATIONS, ...IPL].reduce<string[]>((teams, name) => toggled(teams, name), []);
    expect(all).toHaveLength(TEAMS_MOST);
    expect(all).toContain("Sunrisers Hyderabad");
  });
});
