// The microphone on the remote (voice/voice.ts). On Android the phone's own window listens; on an iPhone this sheet does,
// its rings moving with the voice. Until it has worked twice the sheet comes first, with sentences to try.
import { motion, useReducedMotion, useSpring, useTime, useTransform } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { bridge, haptic, type TvState } from "../bridge";
import { t, tm, useLanguage, type Language } from "../i18n";
import { useWorld } from "../store";
import { understand } from "../voice/understand";
import { act, examplesFor, inIndia, listen, namesOnTv, speakIn, speaksIn, stopListening, voiceChoices, voiceLearnt, voiceWorked } from "../voice/voice";
import * as I from "./icons";
import { OverRoom, Press, Sheet } from "./kit";

type Step = "idle" | "listening" | "working";

const RINGS = [
  { rx: 58, tilt: -24, color: "#74d1ff", seconds: 7 },
  { rx: 72, tilt: 34, color: "#adc6ff", seconds: 11 },
  { rx: 86, tilt: -62, color: "#e9b3ff", seconds: 16 },
];

/** A light on its ring, all the way round in `seconds`. */
function RingLight({ rx, ry, seconds }: { rx: number; ry: number; seconds: number }) {
  const angle = useTransform(useTime(), (ms) => (ms / (seconds * 1000)) * Math.PI * 2);
  const cx = useTransform(angle, (a) => rx * Math.cos(a));
  const cy = useTransform(angle, (a) => ry * Math.sin(a));
  return <motion.circle r="2.6" fill="#fff" opacity="0.9" style={{ cx, cy }} />;
}

/** The microphone in its orbits: they widen with the voice. */
function Orb({ step, level }: { step: Step; level: number }) {
  const still = useReducedMotion();
  const wide = useSpring(1, { stiffness: 260, damping: 22 });
  useEffect(() => wide.set(step === "listening" ? 1.02 + level * 0.28 : 1), [step, level, wide]);
  return (
    <svg width="196" height="196" viewBox="-98 -98 196 196" aria-hidden="true">
      <defs>
        <radialGradient id="voice-core">
          <stop stopColor="#2a3f7d" />
          <stop offset="1" stopColor="#0b1024" />
        </radialGradient>
      </defs>
      <motion.g style={{ scale: wide }}>
        {RINGS.map((ring) => (
          <g key={ring.rx} transform={`rotate(${ring.tilt})`}>
            <ellipse rx={ring.rx} ry={ring.rx * 0.42} fill="none" stroke={ring.color} strokeWidth="1.5" strokeOpacity={step === "listening" ? 0.85 : 0.38} />
            {!still && <RingLight rx={ring.rx} ry={ring.rx * 0.42} seconds={ring.seconds} />}
          </g>
        ))}
      </motion.g>
      <circle r="37" fill="url(#voice-core)" stroke="#adc6ff" strokeOpacity="0.55" strokeWidth="1.4" />
    </svg>
  );
}

export function VoiceControl({ caps, state, say, fail }: {
  caps: ReadonlySet<string>;
  state: TvState | null;
  say: (text: string) => void;
  fail: (e: unknown) => void;
}) {
  const { phone } = useWorld();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("idle");
  const onScreen = useLanguage().language.code;
  const [language, setLanguage] = useState<Language>(speaksIn);
  // Nothing chosen here: the language to speak in follows the one on screen.
  useEffect(() => setLanguage(speaksIn()), [onScreen]);
  const [hearing, setHearing] = useState({ words: "", level: 0 });
  const [trouble, setTrouble] = useState<string | null>(null);
  const busy = useRef(false);
  const live = useRef({ caps, state });
  live.current = { caps, state };
  // On an iPhone the page shows the listening; on Android the phone's own window does, over whatever is here.
  const inPage = phone.voice === "page";

  useEffect(() => bridge.on("hearing", (h: { words: string; level: number }) => setHearing(h)), []);

  const start = useCallback(
    async (spoken: Language) => {
      if (busy.current) return;
      busy.current = true;
      haptic("medium");
      setTrouble(null);
      setHearing({ words: "", level: 0 });
      setStep("listening");
      if (inPage) setOpen(true);
      try {
        const names = namesOnTv(live.current.caps);
        const texts = await listen(spoken);
        if (!texts.length) return;
        setStep("working");
        const said = understand(texts, { language: spoken.code, india: inIndia(spoken), ...(await names) });
        if (!said) {
          haptic("error");
          setTrouble(t("Orbit heard “{words}”, and there is nothing for the TV to do in that.", { words: texts[0] }));
          setOpen(true);
          return;
        }
        const done = await act(said, live.current.caps, live.current.state);
        haptic("success");
        voiceWorked();
        setOpen(false);
        say(done || texts[0]);
      } catch (e) {
        setTrouble(tm((e as Error).message));
        // Seen in the sheet when it is there, else as the remote says any other trouble.
        setOpen((shown) => {
          if (!shown) fail(e);
          return shown;
        });
      } finally {
        busy.current = false;
        setStep("idle");
      }
    },
    [fail, inPage, say],
  );

  const close = () => {
    if (step === "listening") stopListening();
    setOpen(false);
  };
  if (!phone.voice) return null;
  const examples = examplesFor(language);
  return (
    <>
      <Press
        label={t("Speak to the TV")}
        onPress={() => (voiceLearnt() ? void start(language) : setOpen(true))}
        onLong={() => setOpen(true)}
        feel={null}
        className={`glass h-11 w-11 shrink-0 rounded-full ${step === "idle" ? "text-cyan" : "text-lilac"}`}
      >
        <I.Mic size={20} />
      </Press>
      <OverRoom>
        <Sheet open={open} onClose={close} title={t("Speak to the TV")}>
          <div className="flex flex-col items-center">
            <button
              type="button"
              aria-label={step === "listening" ? t("Done speaking") : t("Speak")}
              onClick={() => (step === "listening" ? stopListening() : void start(language))}
              disabled={step === "working"}
              className="relative -my-1 grid place-items-center outline-none"
            >
              <Orb step={step} level={hearing.level} />
              <I.Mic size={30} className="absolute text-snow" />
            </button>
            <p className="min-h-[44px] max-w-[34ch] text-center text-[15.5px] leading-snug" aria-live="polite">
              {step === "listening" ? hearing.words || t("Listening…") : step === "working" ? t("One moment…") : trouble ? <span className="text-rose">{trouble}</span> : t("Tap, and say what the TV should do.")}
            </p>
          </div>

          {examples.length > 0 ? (
            <ul className="mt-3 flex flex-wrap justify-center gap-2" aria-label={t("For example")}>
              {examples.map((e) => (
                <li key={e} lang={language.code} className="rounded-full border border-white/10 bg-white/4 px-3.5 py-2 text-[13.5px] text-muted">
                  “{e}”
                </li>
              ))}
            </ul>
          ) : (
            <p className="mx-auto mt-3 max-w-[36ch] text-center text-[13.5px] leading-snug text-muted">{t("Say an app's name, or what you want to watch.")}</p>
          )}

          <p className="mt-6 text-center text-[12px] text-faint">{t("Speak in")}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-2 pb-1" role="radiogroup" aria-label={t("Speak in")}>
            {voiceChoices().map((l) => (
              <button
                key={l.code}
                type="button"
                role="radio"
                aria-checked={l.code === language.code}
                lang={l.code}
                onClick={() => {
                  haptic("light");
                  speakIn(l.code);
                  setLanguage(l);
                  setTrouble(null);
                }}
                className={`h-10 rounded-full px-4 text-[14px] ${l.code === language.code ? "bg-text text-ink" : "glass text-muted"}`}
              >
                {l.name}
              </button>
            ))}
          </div>
        </Sheet>
      </OverRoom>
    </>
  );
}
