// Speaking to the TV (phone/SPEC.md): what people say, in Hindi as it is spoken (two languages, two scripts), English,
// Portuguese and Spanish, and what the TV then does. What must never happen is here too: the TV going off by mistake.
import { describe, expect, it } from "vitest";
import type { AppEntry, TvInput } from "../bridge";
import { plain, understand, type Room, type Said } from "./understand";
import { WORDS } from "./words";

const app = (label: string): AppEntry => ({ pkg: label.toLowerCase().replace(/\W/g, "."), label });
const APPS = ["YouTube", "YouTube Music", "Netflix", "Prime Video", "JioHotstar", "Sony LIV", "ZEE5", "Orbit Live TV", "Spotify"].map(app);
const INPUTS: TvInput[] = [
  { id: "HDMI_1", label: "Set-top box", port: "HDMI 1", connected: true },
  { id: "HDMI_2", label: "HDMI 2", port: null, connected: false },
];
const room = (language: string): Room => ({ language, apps: APPS, inputs: INPUTS });

/** Short names for the answers, so a table of sentences reads like one. */
const short = (s: Said | null): string => {
  if (!s) return "nothing";
  switch (s.do) {
    case "volume": return `volume ${s.steps > 0 ? "+" : ""}${s.steps}`;
    case "level": return `level ${s.level}`;
    case "mute": return s.on ? "mute" : "unmute";
    case "key": return s.key;
    case "media": return s.action;
    case "app": return `open ${s.app.label}`;
    case "input": return `input ${s.input.id}`;
    case "picture": return s.on ? "picture on" : "picture off";
    case "off": return "off";
    case "offIn": return `off in ${s.minutes}`;
    case "search": return `${s.youTube ? "youtube" : "search"}: ${s.text}`;
  }
};
const table = (language: string, rows: Record<string, string>) =>
  it.each(Object.entries(rows))("%s", (said, want) => expect(short(understand([said], room(language)))).toBe(want));

describe("Hindi, as it is spoken", () => {
  table("hi", {
    "आवाज़ कम करो": "volume -3",
    "आवाज कम कर दो": "volume -3",
    "थोड़ी आवाज़ बढ़ा दो": "volume +3",
    "वॉल्यूम बढ़ाओ": "volume +3",
    "volume कम करो": "volume -3",
    "awaaz kam karo": "volume -3",
    "वॉल्यूम 20 करो": "level 20",
    "आवाज़ बीस पर कर दो": "level 20",
    "आवाज़ ३० करो": "level 30",
    "आवाज़ पाँच कम करो": "volume -5",
    "धीरे करो": "volume -3",
    "आवाज़ बंद करो": "mute",
    "turn off the TV": "off",
    "mute the TV": "mute",
    "म्यूट कर दो": "mute",
    "आवाज़ चालू करो": "unmute",
    "यूट्यूब खोलो": "open YouTube",
    "YouTube खोलो": "open YouTube",
    "youtube kholo": "open YouTube",
    "ज़रा नेटफ्लिक्स लगा दो": "open Netflix",
    "हॉटस्टार चलाओ": "open JioHotstar",
    "जियो हॉटस्टार खोलो": "open JioHotstar",
    "प्राइम वीडियो खोलो": "open Prime Video",
    "यूट्यूब म्यूजिक खोलो": "open YouTube Music",
    "लाइव टीवी चलाओ": "open Orbit Live TV",
    "यूट्यूब पर हनुमान चालीसा चलाओ": "youtube: हनुमान चालीसा",
    "यूट्यूब पे अरिजीत सिंह के गाने लगा दो": "youtube: अरिजीत सिंह के गाने",
    "youtube par hanuman chalisa chalao": "youtube: hanuman chalisa",
    "शोले फिल्म ढूंढो": "search: शोले फिल्म",
    "रामायण दिखाओ": "search: रामायण",
    "रुको": "pause",
    "रोक दो": "pause",
    "चलाओ": "play",
    "फिर से चलाओ": "play",
    "अगला गाना": "next",
    "थोड़ा आगे करो": "forward",
    "पीछे करो": "rewind",
    "पीछे जाओ": "back",
    "वापस जाओ": "back",
    "होम पर जाओ": "home",
    "नीचे": "down",
    "ओके": "ok",
    "एचडीएमआई एक लगा दो": "input HDMI_1",
    "HDMI दो": "input HDMI_2",
    "तस्वीर बंद कर दो": "picture off",
    "स्क्रीन बंद करो": "picture off",
    "स्क्रीन चालू करो": "picture on",
    "टीवी बंद करो": "off",
    "टीवी बंद कर दो": "off",
    "बंद करो": "off",
    "आधे घंटे में बंद कर दो": "off in 30",
    "30 मिनट बाद टीवी बंद कर देना": "off in 30",
    "दो घंटे में टीवी बंद कर दो": "off in 120",
    "डेढ़ घंटे बाद बंद कर देना": "off in 90",
    "टीवी चालू करो": "home",
    // Not the TV: a fan, a light. And leaving an app is not switching the TV off.
    "पंखा बंद करो": "nothing",
    "लाइट बंद कर दो": "nothing",
    "यूट्यूब बंद करो": "home",
    "कर दो": "nothing",
  });
});

describe("English", () => {
  table("en", {
    "volume up": "volume +3",
    "Turn the volume down please": "volume -3",
    "turn it up": "volume +3",
    "set the volume to 25": "level 25",
    "volume down by five": "volume -5",
    "mute the TV": "mute",
    "Open YouTube": "open YouTube",
    "go to Netflix": "open Netflix",
    "play evening raga on YouTube": "youtube: evening raga",
    "search for Sholay": "search: sholay",
    "pause": "pause",
    "next episode": "next",
    "go back": "back",
    "switch to HDMI 1": "input HDMI_1",
    "set-top box": "input HDMI_1",
    "turn the screen off": "picture off",
    "Turn the TV off": "off",
    "turn off the TV in 45 minutes": "off in 45",
    "turn off in half an hour": "off in 30",
    "turn off the kitchen light": "nothing",
    "close YouTube": "home",
    "turn on the TV": "home",
  });
});

describe("Hindi to a phone that is set to English, in India", () => {
  const rows: Record<string, string> = {
    "awaaz kam karo": "volume -3",
    "आवाज़ कम करो": "volume -3",
    "youtube par hanuman chalisa chalao": "youtube: hanuman chalisa",
    "netflix kholo": "open Netflix",
    "tv band kar do": "off",
    "pankha band karo": "nothing",
    // English stays English there.
    "play evening raga on youtube": "youtube: evening raga",
    "volume down": "volume -3",
    "search for sholay": "search: sholay",
  };
  it.each(Object.entries(rows))("%s", (said, want) => expect(short(understand([said], { ...room("en"), india: true }))).toBe(want));

  it("is not tried elsewhere: 'band' is only a word there", () => {
    expect(short(understand(["band"], room("en")))).toBe("search: band");
  });
});

describe("Portuguese and Spanish", () => {
  table("pt-BR", {
    "Abaixa o volume": "volume -3",
    "aumenta o som": "volume +3",
    "volume 15": "level 15",
    "Abre o YouTube": "open YouTube",
    "Toca música sertaneja no YouTube": "youtube: musica sertaneja",
    "Pausa": "pause",
    "Desliga a TV": "off",
    "desliga a TV em meia hora": "off in 30",
    "volta": "back",
    "fecha o Netflix": "home",
  });
  table("es-419", {
    "Baja el volumen": "volume -3",
    "Abre Netflix": "open Netflix",
    "Pon música en YouTube": "youtube: musica",
    "Apaga la tele": "off",
    "apaga la tele en 20 minutos": "off in 20",
  });
});

describe("a language Orbit has no commands for", () => {
  table("ta", {
    "YouTube": "open YouTube",
    "Netflix": "open Netflix",
    "volume up": "volume +3",
    "ரஜினி படம்": "search: ரஜினி படம்",
  });
});

describe("the recogniser's guesses", () => {
  it("are read best first, and a command wins over words that mean nothing here", () => {
    expect(short(understand(["आवारा कम करो", "आवाज़ कम करो"], room("hi")))).toBe("volume -3");
    expect(short(understand(["यूट्यूब खोलो", "टीवी बंद करो"], room("hi")))).toBe("open YouTube");
    expect(understand(["", "  "], room("hi"))).toBeNull();
    expect(understand([], room("hi"))).toBeNull();
  });

  it("find YouTube on a TV that lists no apps", () => {
    expect(short(understand(["यूट्यूब पर भजन लगाओ"], { language: "hi", apps: [] }))).toBe("youtube: भजन");
  });
});

describe("the sentences offered as examples", () => {
  for (const [language, w] of Object.entries(WORDS)) {
    it(`are all understood in ${language}, the last one as off`, () => {
      const answers = w.examples.map((e) => short(understand([e], room(language))));
      expect(answers).not.toContain("nothing");
      expect(answers[1]).toBe("open YouTube");
      expect(answers[2]).toMatch(/^youtube: /);
      expect(answers[answers.length - 1]).toBe("off");
    });
  }
});

describe("plain words", () => {
  it("are the same however they were written", () => {
    expect(plain("आवाज़ — कम करो!")).toBe(plain("आवाज कम करो"));
    expect(plain("  Pon MÚSICA…")).toBe("pon musica");
    expect(plain("वॉल्यूम २५%")).toBe("वॉल्यूम 25");
    expect(plain("काँच")).toBe(plain("कांच"));
  });
});
