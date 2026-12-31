// The remote outside the app (phone/SPEC.md): a button in the phone's notification panel, and a widget on its home
// screen. Android asks the person itself; the page only offers them.
import { bridge } from "./bridge";
import { mark } from "./i18n";

export type Quick = "tile" | "widget";

/** Android's own question; `added` is true once it is there (a home screen only says that it asked). */
export const addQuick = (what: Quick) => bridge.call<{ added: boolean }>("quickAdd", { what }, 120_000).then((r) => r.added === true);

/** What the widget says itself: Android's string resources take these from the page's translations (tools/i18n/phone-strings.cjs). */
export const WIDGET_WORDS = [
  mark("Volume, mute, play and sleep without opening Orbit"),
  mark("Open the remote"),
  mark("Choose your TV in Orbit"),
  mark("Open Orbit to pair the TV again"),
  mark("The TV is not answering"),
  mark("This TV cannot do that"),
];
