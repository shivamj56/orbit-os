#!/usr/bin/env node
// The phone app's few words outside its page (phone/SPEC.md, "The remote outside the app"): the widget's and the tile's,
// as Android string resources. They are translated with the page's texts, so this only copies them: from
// phone/ui/public/locales/*.json into phone/app/android/app/src/main/res/values*/strings.xml.
//
//   node tools/i18n/phone-strings.cjs          writes the files
//   node tools/i18n/phone-strings.cjs --check  fails if a file is not up to date
const fs = require("fs");
const path = require("path");
const { LANGUAGES } = require("./languages.cjs");

const repo = path.resolve(__dirname, "../..");
const res = path.join(repo, "phone/app/android/app/src/main/res");
const check = process.argv.includes("--check");

// The English texts, as the page's list has them (phone/ui/src/quick.ts marks the ones no screen shows).
const words = {
  quick_widget: "Volume, mute, play and sleep without opening Orbit",
  quick_open: "Open the remote",
  quick_choose: "Choose your TV in Orbit",
  quick_no_tv: "Open Orbit to pair the TV again",
  quick_away: "The TV is not answering",
  quick_cannot: "This TV cannot do that",
  volume_down: "Volume down",
  mute: "Mute",
  volume_up: "Volume up",
  play: "Play or pause",
  sleep: "Sleep",
};

const listed = new Set(JSON.parse(fs.readFileSync(path.join(repo, "phone/ui/i18n/source.json"), "utf8")).texts?.map((e) => e.text) ?? []);
for (const text of Object.values(words)) {
  if (listed.size && !listed.has(text)) throw new Error(`"${text}" is not among the page's texts: run extract.cjs, or mark it in phone/ui/src/quick.ts`);
}

const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/"/g, '\\"').replace(/^([@?])/, "\\$1");
const file = (rows, first) =>
  `<?xml version="1.0" encoding="utf-8"?>\n<!-- Made by tools/i18n/phone-strings.cjs from the page's translations: change those, not this file. -->\n<resources>\n${first}${rows}</resources>\n`;
const row = (name, text) => `    <string name="${name}">${escape(text)}</string>\n`;

const out = new Map();
out.set("values", file(Object.entries(words).map(([n, t]) => row(n, t)).join(""), '    <string name="app_name" translatable="false">Orbit</string>\n'));
for (const language of LANGUAGES) {
  if (language.code === "en") continue;
  const at = path.join(repo, `phone/ui/public/locales/${language.code}.json`);
  if (!fs.existsSync(at)) continue;
  const said = JSON.parse(fs.readFileSync(at, "utf8"));
  // A word not translated yet is left out: Android then takes the English one.
  const rows = Object.entries(words).flatMap(([n, t]) => (typeof said[t] === "string" && said[t] ? [row(n, said[t])] : [])).join("");
  if (rows) for (const q of language.android) out.set(`values-${q}`, file(rows, ""));
}

let stale = 0;
for (const [folder, text] of out) {
  const at = path.join(res, folder, "strings.xml");
  if (fs.existsSync(at) && fs.readFileSync(at, "utf8") === text) continue;
  if (check) {
    console.error(`not up to date: ${path.relative(repo, at)}`);
    stale++;
    continue;
  }
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.writeFileSync(at, text);
}
if (stale) process.exit(1);
console.log(`${out.size} folders${check ? " up to date" : ""}`);
