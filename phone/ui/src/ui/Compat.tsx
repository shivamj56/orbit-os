// "Is your TV compatible?" (phone/SPEC.md). The question it answers in three seconds: will Orbit work on MY TV? The home
// is a system with this phone in the middle. The list says it for every TV in orbit at a glance; one TV opens into the
// answer, whose rule it is when the answer is "only as a remote", what works, and what the TV says about itself. The
// drawings are in Hologram.tsx.
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { chooseTv, haptic, type Status } from "../bridge";
import { checkTvs, chooseChecked, closeCompat, featuresOf, look, openCompat, useCompat, type CheckedTv, type Feature } from "../compat";
import { countEntry, guideDone, guideWaits, useGuide } from "../guide";
import { catalog } from "../setup/catalog";
import { chooseTv as chooseForSetup, openSetup } from "../setup/flow";
import { MAKE_NAMES, MAKERS, SYSTEMS } from "../makes";
import { mark, t, tm } from "../i18n";
import { ArrowHint, guideWords, SwipeHand, TapHand } from "./Hand";
import { HomeSystem, RingGauge, ScreenMark, SystemMark, TvHologram } from "./Hologram";
import * as I from "./icons";
import { Press, Sheet } from "./kit";

const ease = [0.25, 1, 0.5, 1] as const;

/** The page's one surface: the room's dark, lit from its upper corner, on a hairline. */
const PANE = "border border-white/10 bg-[linear-gradient(118deg,rgb(116_209_255/0.075),rgb(255_255_255/0.022)_46%)]";
const TOP_LIGHT = { boxShadow: "inset 0 1px 0 rgb(216 243 255 / 0.09)" };

/** The list and one TV slide past each other, the way the person went. */
const slide = {
  enter: (dir: number) => ({ opacity: 0, x: dir * 26 }),
  center: { opacity: 1, x: 0, transition: { duration: 0.32, ease } },
  exit: (dir: number) => ({ opacity: 0, x: dir * -20, transition: { duration: 0.16 } }),
};

const nameOf = (tv: Pick<CheckedTv, "name">) => (tv.name === "TV" ? t("Your TV") : tv.name);
/** A model in plain words when Orbit knows it, else as the TV writes it. */
const modelOf = (tv: CheckedTv) => (tv.model ? catalog.models[tv.model]?.name ?? tv.model : null);

export function CompatSheet({ status }: { status: Status }) {
  const c = useCompat();
  const tvs = checkTvs(status, c.tvs, c.others);
  const tv = c.chosen ? tvs.find((x) => x.address === c.chosen) ?? null : null;
  const body = useRef<HTMLDivElement>(null);

  // A TV's page starts at its top; the hand shows only when there is more below than fits.
  const [longer, setLonger] = useState(false);
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    setLonger(false);
    if (!tv) return;
    const timer = window.setTimeout(() => {
      const el = body.current;
      if (el) setLonger(el.scrollHeight - el.clientHeight > 80);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [tv?.address]);
  // Time to read the answer first: the hand is for someone who has stopped there.
  const swipe = useGuide("swipe", c.open && !!tv && longer, 2000);
  // The list comes in with the sheet; only from then on do the two pages slide. (Not AnimatePresence's initial={false}:
  // that would also stop everything inside from moving, the light that sweeps the orbits among them.)
  const slides = useRef(false);
  if (tv) slides.current = true;
  else if (!c.open) slides.current = false;

  return (
    <MotionConfig reducedMotion="user">
      <Sheet
        open={c.open}
        onClose={closeCompat}
        title={t("Is your TV compatible?")}
        tall
        body={body}
        onScroll={() => {
          if ((body.current?.scrollTop ?? 0) > 40) guideDone("swipe");
        }}
        over={<AnimatePresence>{swipe && <SwipeHand words={guideWords.swipe()} />}</AnimatePresence>}
      >
        <AnimatePresence mode="wait" custom={tv ? 1 : -1}>
          <motion.div
            key={tv?.address ?? "list"}
            custom={tv ? 1 : -1}
            variants={slide}
            initial={slides.current ? "enter" : false}
            animate="center"
            exit="exit"
            className="flex min-h-full flex-col"
          >
            {tv ? <OneTv tv={tv} status={status} /> : <TvList tvs={tvs} busy={c.busy} looked={c.rounds > 0} error={c.error} open={c.open} />}
          </motion.div>
        </AnimatePresence>
      </Sheet>
    </MotionConfig>
  );
}

// ---- the list ----

function TvList({ tvs, busy, looked, error, open }: { tvs: CheckedTv[]; busy: boolean; looked: boolean; error: string | null; open: boolean }) {
  const guiding = useGuide("tap", open && tvs.length > 0, 1000);
  // While the hand shows where to tap, the rest steps back.
  const back = guiding ? "opacity-40" : "";
  return (
    <>
      <p className={`text-[15px] leading-snug text-muted transition-opacity duration-300 ${back}`}>{t("Tap your TV to see what Orbit can do on it.")}</p>
      <div className={`transition-opacity duration-300 ${back}`}>
        <HomeSystem tvs={tvs} busy={busy} />
        <div className="flex min-h-11 items-center justify-between gap-3">
          <span className="text-[13.5px] text-muted" aria-live="polite">
            {busy
              ? t("Looking on this Wi-Fi")
              : tvs.length === 0
                ? t("No TV found yet")
                : tvs.length === 1
                  ? t("Found one TV")
                  : t("Found {length} TVs", { length: tvs.length })}
          </span>
          {!busy && (
            <button type="button" onClick={look} className="min-h-11 px-1 text-[14.5px] font-medium text-cyan">
              {t("Look again")}
            </button>
          )}
        </div>
      </div>
      <ul className="mt-1 flex flex-col gap-3">
        {tvs.map((tv, i) => (
          <motion.li
            key={tv.address}
            layout="position"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: guiding && i > 0 ? 0.35 : 1, y: 0 }}
            transition={{ duration: 0.35, ease }}
            className="relative"
          >
            <TvRow tv={tv} />
            <AnimatePresence>{guiding && i === 0 && <TapHand words={guideWords.tap()} />}</AnimatePresence>
          </motion.li>
        ))}
      </ul>
      {tvs.length === 0 && (looked ? <NoneFound error={error} /> : <Waiting />)}
    </>
  );
}

/** Where the TVs will come, while Orbit is still looking. */
const Waiting = () => (
  <div className="flex flex-col gap-3" aria-hidden="true">
    {[0, 1, 2].map((i) => (
      <div key={i} className="flex items-center gap-3.5 rounded-[22px] border border-white/7 p-3.5" style={{ opacity: 1 - i * 0.32 }}>
        <span className="h-12 w-14 shrink-0 rounded-[10px] border border-white/10" />
        <span className="flex flex-1 flex-col gap-2.5">
          <span className="h-3 w-[46%] rounded-full bg-white/8" />
          <span className="h-2.5 w-[32%] rounded-full bg-white/5" />
        </span>
      </div>
    ))}
  </div>
);

/** The answer in the list: its words and its colour. */
function answerOf(tv: CheckedTv): { words: string; tone: string } {
  switch (tv.verdict) {
    case "on":
      return { words: t("Orbit OS is on it"), tone: "text-mint" };
    case "full":
      return { words: t("Full Orbit OS"), tone: "text-mint" };
    case "remote":
      return { words: `${MAKE_NAMES[tv.kind!]} · ${t("as a remote")}`, tone: "text-cyan" };
    case "unsure":
      return { words: modelOf(tv) ?? tv.address, tone: "text-muted" };
  }
}

function TvRow({ tv }: { tv: CheckedTv }) {
  const answer = answerOf(tv);
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.98 }}
      onClick={() => {
        haptic("medium");
        guideDone("tap");
        chooseChecked(tv.address);
      }}
      className={`flex w-full items-center gap-3.5 rounded-[22px] p-3.5 text-start ${PANE}`}
      style={TOP_LIGHT}
    >
      <ScreenMark verdict={tv.verdict} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16.5px] font-medium">{nameOf(tv)}</span>
        <span className={`mt-0.5 block truncate text-[13.5px] ${answer.tone}`}>{answer.words}</span>
      </span>
      <RingGauge verdict={tv.verdict} />
      <I.Caret dir="right" size={15} strokeWidth={2} className="shrink-0 text-faint" />
    </motion.button>
  );
}

/** Nothing answered: what to check, and what each make can have, so the person still gets an answer. */
function NoneFound({ error }: { error: string | null }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[14px] leading-snug text-muted">
        {error ? tm(error) : t("Turn the TV on and check it uses the same Wi-Fi. A TV on a cable can still be found if it is on the same router.")}
      </p>
      <div className={`divide-y divide-white/8 rounded-[22px] px-4 ${PANE}`} style={TOP_LIGHT}>
        <MakeLine verdict="full" makes="Google TV, Android TV" gets={t("Full Orbit OS")} />
        <MakeLine verdict="remote" makes="LG, Samsung, Roku, Fire TV" gets={t("as a remote")} />
      </div>
    </div>
  );
}

const MakeLine = ({ verdict, makes, gets }: { verdict: "full" | "remote"; makes: string; gets: string }) => (
  <div className="flex items-center gap-3.5 py-3.5">
    <RingGauge verdict={verdict} />
    <span className="min-w-0 flex-1 text-[15px]">{makes}</span>
    <span className={`shrink-0 text-[13px] ${verdict === "full" ? "text-mint" : "text-cyan"}`}>{gets}</span>
  </div>
);

// ---- one TV ----

const FEATURES: Record<Feature, string> = {
  remote: mark("This phone as the TV's remote"),
  apps: mark("Opening the TV's apps from the phone"),
  typing: mark("Typing on the TV with the phone's keyboard"),
  home: mark("A calm home screen and the ad apps switched off, with one-tap undo."),
  help: mark("Help: see the TV's screen"),
};
const FEATURE_ICONS: Record<Feature, typeof I.Remote> = { remote: I.Remote, apps: I.Apps, typing: I.Keyboard, home: I.Home, help: I.Eye };
/** Some of these texts are sentences elsewhere: in a list they end without their full stop. */
const listed = (words: string) => t(words).replace(/[.。।]$/, "");

function OneTv({ tv, status }: { tv: CheckedTv; status: Status }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  const maker = tv.kind ? MAKERS[tv.kind] : undefined;
  const system = tv.kind ? SYSTEMS[tv.kind] ?? null : tv.verdict === "unsure" ? null : SYSTEMS.androidtv!;
  const { works, locked } = featuresOf(tv);
  const said = {
    on: t("Orbit OS is on it"),
    full: t("The full Orbit OS can go on this TV"),
    remote: t("Orbit works here as a remote"),
    unsure: t("Orbit could not tell what this TV runs"),
  }[tv.verdict];
  const why =
    tv.verdict === "full"
      ? t("Google TV and Android TV let an app change the home screen, so this phone can set Orbit OS up on it.")
      : tv.verdict === "unsure"
        ? t("If the TV has the Google Play Store, it is a Google TV or Android TV, and the full Orbit OS can go on it.")
        : null;
  const screen = {
    on: { label: "Orbit OS", system: null },
    full: { label: "Google TV", system: "Android TV" },
    remote: { label: tv.kind ? MAKE_NAMES[tv.kind] : "", system },
    unsure: { label: "?", system: null },
  }[tv.verdict];
  return (
    <>
      <div className="flex items-center gap-1">
        <Press label={t("Back")} onPress={() => chooseChecked(null)} className="-ms-2.5 h-11 w-11 shrink-0 rounded-full text-muted">
          <I.Caret size={20} strokeWidth={2} />
        </Press>
        <h3 ref={heading} tabIndex={-1} className="min-w-0 truncate text-[17px] font-medium outline-none">
          {nameOf(tv)}
        </h3>
      </div>

      <TvHologram verdict={tv.verdict} label={screen.label} system={screen.system} />
      <p className={`mt-1 text-center font-display text-[27px] leading-tight font-light tracking-[-0.015em] text-balance ${locked.length === 0 && works.length > 0 ? "text-mint" : ""}`}>
        {said}
      </p>
      {why && <p className="mx-auto mt-2.5 max-w-[36ch] text-center text-[14.5px] leading-snug text-balance text-muted">{why}</p>}

      {maker && (
        <section className="mt-5 rounded-[22px] border border-gold/25 bg-[linear-gradient(118deg,rgb(255_233_179/0.1),rgb(255_255_255/0.02)_56%)] p-4">
          <div className="flex items-start gap-3">
            <I.Lock size={20} className="mt-px shrink-0 text-gold" />
            <h4 className="text-[16px] leading-snug font-medium">{t("This is {make}'s rule, not a fault in Orbit", { make: maker })}</h4>
          </div>
          <p className="mt-2 text-[14.5px] leading-[1.5] text-muted">
            {t("The full Orbit OS is a new home screen for the TV. {make} does not let any app change the home screen on its TVs, so it is the same for every app, not only Orbit.", {
              make: maker,
            })}
          </p>
        </section>
      )}

      {works.length > 0 && <Signal works={works} locked={maker ? locked : []} maker={maker} />}
      {tv.verdict === "remote" && (
        <p className="mt-2 px-1 text-[14px] leading-snug text-muted">{t("Want the full Orbit OS here? It can go on a Google TV stick in this TV's HDMI port.")}</p>
      )}

      <Facts
        facts={[
          { name: t("Model"), value: modelOf(tv), lead: true },
          { name: t("Brand"), value: tv.kind && tv.kind !== "androidtv" ? MAKE_NAMES[tv.kind] : null },
          { name: t("Screen size"), value: tv.inches ? `${tv.inches}″` : null, screen: true },
          { name: t("System"), value: system },
          { name: t("Software version"), value: tv.software },
          { name: t("The TV's address"), value: tv.address },
        ]}
      />

      <NextStep tv={tv} status={status} />
    </>
  );
}

/**
 * What works, as Orbit's signal going through the TV: from one thing to the next on a wire of light, up to the maker's
 * lock. What is behind the lock stays dark.
 */
function Signal({ works, locked, maker }: { works: Feature[]; locked: Feature[]; maker?: string }) {
  const still = useReducedMotion();
  const gate = locked.length > 0;
  return (
    <div className="isolate mt-6">
      <section className="relative" aria-label={t("Works on this TV")}>
        <Stop icon={<I.Planet size={19} />} tone="head" wire>
          <h4 className="text-[13.5px] font-medium text-cyan">{t("Works on this TV")}</h4>
        </Stop>
        <ul>
          {works.map((f, i) => {
            const Icon = FEATURE_ICONS[f];
            return (
              <li key={f}>
                <Stop icon={<Icon size={18} />} tone="lit" wire={gate || i < works.length - 1}>
                  {listed(FEATURES[f])}
                </Stop>
              </li>
            );
          })}
        </ul>
        {!still && (
          <span aria-hidden="true" className={`absolute start-[17px] top-[27px] w-[4px] overflow-hidden ${gate ? "bottom-[-8px]" : "bottom-[40px]"}`}>
            <motion.span
              className="absolute inset-0"
              style={{ background: "linear-gradient(to bottom, rgb(116 209 255 / 0) 74%, #74d1ff 95%, #f2fbff)" }}
              initial={{ y: "-100%", opacity: 0 }}
              animate={{ y: ["-100%", "0%"], opacity: [0, 1, 1, 0] }}
              transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 1, ease: "easeInOut" }}
            />
          </span>
        )}
      </section>
      {gate && maker && (
        <section aria-label={t("Locked by {make}", { make: maker })}>
          <Stop icon={<I.Lock size={18} />} tone="gate" wire>
            <h4 className="text-[13.5px] font-medium text-gold">{t("Locked by {make}", { make: maker })}</h4>
          </Stop>
          <ul>
            {locked.map((f, i) => {
              const Icon = FEATURE_ICONS[f];
              return (
                <li key={f}>
                  <Stop icon={<Icon size={18} />} tone="dark" wire={i < locked.length - 1}>
                    {listed(FEATURES[f])}
                  </Stop>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

const BROKEN = "bg-[repeating-linear-gradient(to_bottom,rgb(255_233_179/0.5)_0_3px,transparent_3px_8px)]";
const STOPS = {
  head: { node: "border-cyan/70 bg-[#10203f] text-cyan", wire: "bg-cyan/55", words: "" },
  lit: { node: "border-cyan/45 bg-[#0c1426] text-text", wire: "bg-cyan/55", words: "" },
  gate: { node: "border-gold/70 bg-[#1d1a1c] text-gold", wire: BROKEN, words: "" },
  dark: { node: "border-dashed border-white/25 bg-[#0c0f19] text-faint", wire: BROKEN, words: "text-muted" },
} as const;

/** One stop on the wire. Every stop's light sits at the same height in it, so a wire as long as the stop meets the next. */
function Stop({ icon, tone, wire, children }: { icon: ReactNode; tone: keyof typeof STOPS; wire?: boolean; children: ReactNode }) {
  const style = STOPS[tone];
  return (
    <div className="relative flex min-h-[54px] items-start gap-3.5 py-2">
      {wire && <span aria-hidden="true" className={`absolute start-[18px] top-[27px] h-full w-[2px] ${style.wire}`} />}
      <span className={`relative z-[1] grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full border ${style.node}`}>{icon}</span>
      <span className={`flex min-h-[38px] items-center text-[15px] leading-snug ${style.words}`}>{children}</span>
    </div>
  );
}

interface Fact {
  name: string;
  value: string | null;
  /** The one worth the whole width. */
  lead?: boolean;
  /** Drawn with a small screen and its diagonal. */
  screen?: boolean;
}

/** What the TV says about itself. What it did not say is not there at all. */
function Facts({ facts }: { facts: Fact[] }) {
  const said = facts.filter((f) => f.value);
  // Two to a row under the lead; one left alone gets the row.
  const small = said.filter((f) => !f.lead);
  return (
    <section className="mt-6" aria-label={t("This TV")}>
      <h4 className="px-1 text-[13.5px] font-medium text-muted">{t("This TV")}</h4>
      <dl className="mt-2.5 grid grid-cols-2 gap-2.5">
        {said.map((f) => {
          const whole = f.lead || (small.length % 2 === 1 && f === small[small.length - 1]);
          return (
            <div key={f.name} className={`relative min-w-0 overflow-hidden rounded-[18px] p-3.5 ${PANE} ${whole ? "col-span-2" : ""}`} style={TOP_LIGHT}>
              <dt className="text-[12.5px] leading-snug text-muted">{f.name}</dt>
              <dd className={`tabular mt-1 font-display leading-tight [overflow-wrap:anywhere] ${f.lead ? "text-[24px] font-light" : "text-[18px]"}`}>{f.value}</dd>
              {f.screen && (
                <svg width="40" height="26" viewBox="0 0 40 26" fill="none" className="rtl-flip absolute end-3.5 bottom-3.5" aria-hidden="true">
                  <rect x="1" y="1" width="38" height="24" rx="3.5" stroke="#adc6ff" strokeOpacity="0.6" strokeWidth="1.4" />
                  <path d="M6 20.5 34 5.5M30.5 5h4v4M9.5 21h-4v-4" stroke="#74d1ff" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </div>
          );
        })}
      </dl>
    </section>
  );
}

const FOOT = "calc(-1 * max(20px, var(--inset-bottom)))";

/** The one thing to do next, always in reach at the foot. */
function NextStep({ tv, status }: { tv: CheckedTv; status: Status }) {
  const here = status.state === "connected" && status.tv?.address === tv.address;
  const connect = () => {
    haptic("medium");
    closeCompat();
    if (!here && tv.connect) chooseTv(tv.connect).catch(() => {});
  };
  const setUp = () => {
    haptic("medium");
    closeCompat();
    openSetup("install");
    chooseForSetup({ name: tv.name, address: tv.address, model: tv.model, orbit: false });
  };
  // "unsure" too: the person knows whether the TV has the Play Store, and Setup finds out what it is.
  const main =
    tv.verdict === "full" || tv.verdict === "unsure"
      ? { words: t("Set up Orbit OS on this TV"), go: setUp }
      : { words: here ? t("Open the remote") : t("Connect"), go: connect };
  return (
    <div
      className="sticky z-10 -mx-5 mt-auto bg-gradient-to-t from-[#0b0d15] from-65% to-transparent px-5 pt-9"
      // Down to the sheet's own edge, over the room it keeps at its foot: nothing shows below the button.
      style={{ bottom: FOOT, marginBottom: FOOT, paddingBottom: "max(20px, var(--inset-bottom))" }}
    >
      <motion.button
        type="button"
        whileTap={{ scale: 0.97 }}
        onClick={main.go}
        className="h-[54px] w-full rounded-full bg-[linear-gradient(96deg,#74d1ff,#adc6ff_55%,#e9b3ff)] text-[16.5px] font-semibold text-deep"
      >
        {main.words}
      </motion.button>
    </div>
  );
}

// ---- the way in, on the first screen ----

/** The first screen's way to this page, with a comet to it for someone who has not used it yet. */
export function CompatEntry() {
  const { open } = useCompat();
  const still = useReducedMotion();
  const pointing = useGuide("entry", !open, 1200);
  useEffect(() => {
    if (pointing) countEntry();
  }, [pointing]);
  return (
    <div>
      {/* Its room is there before the arrow is: buttons that moved down as it came made a tap land on the wrong one. */}
      <AnimatePresence initial={false}>
        {(pointing || guideWaits("entry")) && <ArrowHint words={guideWords.entry()} shown={pointing} />}
      </AnimatePresence>
      <motion.button
        type="button"
        whileTap={{ scale: 0.98 }}
        onClick={() => {
          haptic("medium");
          guideDone("entry");
          openCompat();
        }}
        className={`relative mb-3 flex w-full items-center gap-3.5 rounded-[24px] p-4 text-start ${PANE}`}
        style={TOP_LIGHT}
      >
        {/* The card's edge takes the light where the comet lands. */}
        {pointing && (
          <motion.span
            aria-hidden="true"
            className="absolute inset-x-[14%] -top-px h-[2px] bg-[linear-gradient(90deg,transparent,#74d1ff,#eafaff,#adc6ff,transparent)]"
            initial={{ opacity: 0, scaleX: 0.3 }}
            animate={still ? { opacity: 0.8, scaleX: 1 } : { opacity: [0, 0, 1, 0], scaleX: [0.3, 0.3, 1, 1] }}
            transition={still ? { duration: 0 } : { duration: 1.85, repeat: Infinity, times: [0, 0.72, 0.84, 1], ease: "easeOut" }}
          />
        )}
        <SystemMark />
        <span className="min-w-0 flex-1">
          <span className="block text-[15.5px]">{t("Is your TV compatible?")}</span>
          <span className="mt-0.5 block text-[13px] leading-snug text-muted">{t("See what Orbit can do on each TV on this Wi-Fi.")}</span>
        </span>
        <I.Caret dir="right" size={16} strokeWidth={2} className="shrink-0 text-faint" />
      </motion.button>
    </div>
  );
}
