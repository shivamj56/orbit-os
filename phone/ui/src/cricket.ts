// The cricket score on the TV (phone/SPEC.md, "Cricket score"): where it is offered, and the teams to choose from, by the
// names the TV's feed uses.
import type { Phone } from "./bridge";
import { mark } from "./i18n";

export const NATIONS = [
  mark("India"),
  mark("India Women"),
  mark("Australia"),
  mark("England"),
  mark("Pakistan"),
  mark("New Zealand"),
  mark("South Africa"),
  mark("Sri Lanka"),
  mark("Bangladesh"),
  mark("West Indies"),
  mark("Afghanistan"),
  mark("Nepal"),
  mark("Ireland"),
  mark("Zimbabwe"),
];

export const IPL = [
  "Chennai Super Kings",
  "Delhi Capitals",
  "Gujarat Titans",
  "Kolkata Knight Riders",
  "Lucknow Super Giants",
  "Mumbai Indians",
  "Punjab Kings",
  "Rajasthan Royals",
  "Royal Challengers Bengaluru",
  "Sunrisers Hyderabad",
];

/** As many teams as the TV keeps (CricketFeed.teams). */
export const TEAMS_MOST = 12;

/** Where people follow cricket, by the phone's own time zone. */
const HERE =
  /^(Asia\/(Kolkata|Calcutta|Karachi|Dhaka|Dacca|Colombo|Kathmandu|Katmandu|Kabul|Thimphu|Dubai|Muscat|Qatar|Bahrain|Kuwait|Riyadh)|Australia\/.*|Pacific\/Auckland|Europe\/(London|Dublin|Belfast)|Africa\/(Johannesburg|Harare|Windhoek|Nairobi|Kampala)|America\/(Jamaica|Barbados|Port_of_Spain|Guyana|Grenada|Antigua|St_Lucia|St_Vincent|Dominica|St_Kitts))$/;

export function cricketHere(zone = Intl.DateTimeFormat().resolvedOptions().timeZone): boolean {
  return HERE.test(zone ?? "");
}

/**
 * On an iPhone it is left out for now: Apple lets an app show another service's content only where that service's terms
 * say so, and the feed's publisher says nothing either way.
 */
export const cricketOffered = (phone: Pick<Phone, "platform">, zone?: string) => phone.platform !== "ios" && cricketHere(zone);

const plain = (name: string) => name.trim().toLowerCase();

export const follows = (teams: readonly string[], name: string) => teams.some((team) => plain(team) === plain(name));

/** This team chosen, or no longer. */
export const toggled = (teams: readonly string[], name: string): string[] =>
  follows(teams, name) ? teams.filter((team) => plain(team) !== plain(name)) : [...teams, name].slice(-TEAMS_MOST);
