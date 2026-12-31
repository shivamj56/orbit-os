// The guide's drawings (guide.ts), as games teach a first move, in Orbit's own light: a hand made of the globe's grid,
// with a light at every joint and an orbit where its finger lands, and a comet to a place worth knowing. They only
// point: never in the way of a touch, silent for a screen reader (the page says the same in words), and still for
// someone who asked their phone for less motion. No filters and no blur: a mid-range phone draws them without a hitch.
import { motion, useReducedMotion, type Transition } from "framer-motion";
import { useId } from "react";
import { t } from "../i18n";

const ease = [0.25, 1, 0.5, 1] as const;

// ---- the hand ----

/** Its outline, the index finger up: the fingertip is at 30, 7 of 84 x 112, and the wrist fades out at the foot. */
const OUTLINE =
  "M24 13.4C24 9.7 26.6 6.8 30 6.8s6 2.9 6 6.6V41c.5-2.8 2.7-4.7 5.5-4.7 3.1 0 5.4 2.4 5.4 5.5v1.9c.7-2.4 2.8-4 5.4-4 3 0 5.3 2.4 5.3 5.4v1.7c.7-1.9 2.5-3.1 4.7-3.1 2.8 0 4.9 2.2 4.9 5V64c0 13.2-5.6 22.8-14.4 28.6L51 112H29.5l-1.7-17.4c-5-4-9-9.4-12.1-15.6L7.6 63.4c-1.8-3.4-.8-7 2.2-8.6 2.9-1.6 6.4-.6 8.4 2.4l5.8 8.6z";

/** Its joints, finger by finger from the tip, each ending at the wrist: where a camera would see a hand. */
const FINGERS: [number, number][][] = [
  [[30, 13], [30, 25], [30.4, 39], [32.5, 57]],
  [[41.4, 42.5], [42.6, 58.5]],
  [[52.2, 46], [52, 61.5]],
  [[62.2, 50.5], [60.4, 65]],
  [[12.4, 60], [19, 72], [28, 82]],
];
const WRIST = "40 94";

function HoloHand({ width = 80 }: { width?: number }) {
  const id = useId();
  const rows = Array.from({ length: 15 }, (_, i) => 15 + i * 6.6);
  return (
    <svg width={width} height={(width * 112) / 84} viewBox="0 0 84 112" fill="none">
      <defs>
        <linearGradient id={`${id}-edge`} x1="18" y1="4" x2="62" y2="104" gradientUnits="userSpaceOnUse">
          <stop stopColor="#eafaff" />
          <stop offset="0.24" stopColor="#74d1ff" />
          <stop offset="0.62" stopColor="#adc6ff" />
          <stop offset="1" stopColor="#e9b3ff" />
        </linearGradient>
        <linearGradient id={`${id}-glass`} x1="30" y1="6" x2="44" y2="108" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1f3f70" stopOpacity="0.96" />
          <stop offset="0.5" stopColor="#14213f" stopOpacity="0.95" />
          <stop offset="1" stopColor="#1a1735" stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id={`${id}-fade`} x1="0" y1="74" x2="0" y2="111" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${id}-tip`}>
          <stop stopColor="#fff" />
          <stop offset="0.28" stopColor="#9fe0ff" stopOpacity="0.85" />
          <stop offset="1" stopColor="#74d1ff" stopOpacity="0" />
        </radialGradient>
        <mask id={`${id}-mask`} maskUnits="userSpaceOnUse" x="-6" y="-6" width="96" height="124">
          <rect x="-6" y="-6" width="96" height="124" fill={`url(#${id}-fade)`} />
        </mask>
        <clipPath id={`${id}-clip`}>
          <path d={OUTLINE} />
        </clipPath>
      </defs>
      <g mask={`url(#${id}-mask)`}>
        <path d={OUTLINE} stroke="#74d1ff" strokeOpacity="0.16" strokeWidth="7" strokeLinejoin="round" />
        <path d={OUTLINE} fill={`url(#${id}-glass)`} />
        {/* The globe's grid, bent over the hand. */}
        <g clipPath={`url(#${id}-clip)`} stroke="#8fd6ff" strokeWidth="0.8">
          {rows.map((y) => (
            <path key={y} d={`M0 ${y}Q38 ${y + 9} 84 ${y - 1}`} strokeOpacity="0.3" />
          ))}
          <path d="M27 8C26 40 24 74 33 112M33.4 8C34 44 36 78 41 112M47 40C49 68 48 90 47 112M57 44C59 70 56 90 53 112M13 56C20 72 27 88 35 112" strokeOpacity="0.2" />
        </g>
        <path d={OUTLINE} stroke={`url(#${id}-edge)`} strokeWidth="1.8" strokeLinejoin="round" />
        {/* Its bones of light. */}
        <g stroke="#cfe6ff" strokeOpacity="0.62" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round">
          {FINGERS.map((joints, i) => (
            <path key={i} d={`M${joints.map(([x, y]) => `${x} ${y}`).join("L")}L${WRIST}`} />
          ))}
        </g>
        {FINGERS.flat().map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="1.9" fill="#f2f8ff" />
        ))}
      </g>
      <circle cx="30" cy="12" r="12" fill={`url(#${id}-tip)`} />
      <circle cx="30" cy="12" r="2.7" fill="#fff" />
    </svg>
  );
}

/** The guide's words: a readout beside the hand, on a thin edge of light. */
function Readout({ children, className = "" }: { children: string; className?: string }) {
  return (
    <span
      className={`rounded-[14px] border border-cyan/45 bg-[#0a1122]/95 px-3.5 py-2 text-center text-[14px] leading-tight font-medium text-text ${className}`}
      style={{ boxShadow: "inset 0 1px 0 rgb(216 243 255 / 0.22)" }}
    >
      {children}
    </span>
  );
}

const fades = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0, transition: { duration: 0.18 } }, transition: { duration: 0.3 } };

/** Four corners that close on what the finger is about to touch, as a camera finds its subject. */
function Lock({ still }: { still: boolean | null }) {
  const corner = "absolute h-7 w-7 border-cyan";
  return (
    <motion.span
      className="absolute -inset-[5px]"
      initial={still ? false : { opacity: 0, scale: 1.07 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.5, ease }}
    >
      <span className={`${corner} top-0 left-0 rounded-tl-[26px] border-t-2 border-l-2`} />
      <span className={`${corner} top-0 right-0 rounded-tr-[26px] border-t-2 border-r-2`} />
      <span className={`${corner} bottom-0 left-0 rounded-bl-[26px] border-b-2 border-l-2`} />
      <span className={`${corner} right-0 bottom-0 rounded-br-[26px] border-r-2 border-b-2`} />
    </motion.span>
  );
}

/**
 * Taps whatever it is placed in (which must be `relative`), over and over: past the names, on the side where the row
 * ends. In a right-to-left language all of it is the other way round, a left hand included.
 */
export function TapHand({ words }: { words: string }) {
  const still = useReducedMotion();
  const id = useId();
  const way = document.documentElement.dir === "rtl" ? -1 : 1;
  const beat = 1.9;
  const loop: Transition = { duration: beat, repeat: Infinity, ease: "easeInOut", times: [0, 0.38, 0.5, 0.64, 1] };
  return (
    <motion.div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10" {...fades}>
      <Lock still={still} />
      {/* The spot under the fingertip. */}
      <div className="absolute start-[66%] top-1/2 w-0">
        {/* Where it lands, light goes into orbit. */}
        <svg className="absolute -start-[60px] -top-[45px]" width="120" height="90" viewBox="-60 -45 120 90" fill="none">
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="1" y2="0">
              <stop stopColor="#74d1ff" />
              <stop offset="0.55" stopColor="#adc6ff" />
              <stop offset="1" stopColor="#e9b3ff" />
            </linearGradient>
          </defs>
          {[-16, 34].map((tilt, i) => (
            <g key={tilt} transform={`rotate(${tilt * way})`}>
              <motion.ellipse
                rx="46"
                ry="15"
                stroke={`url(#${id})`}
                strokeWidth="1.7"
                initial={still ? { scale: 0.62, opacity: 0.6 } : { scale: 0.12, opacity: 0 }}
                animate={still ? { scale: 0.62, opacity: 0.6 } : { scale: [0.12, 0.12, 1], opacity: [0, 1, 0] }}
                transition={still ? { duration: 0 } : { duration: beat, repeat: Infinity, times: [0, 0.48, 1], ease: "easeOut", delay: i * 0.12 }}
              />
            </g>
          ))}
        </svg>
        <motion.div
          className="absolute -start-[29px] -top-[11px]"
          style={{ originX: way > 0 ? 0.36 : 0.64, originY: 0.1 }}
          initial={still ? false : { x: 24 * way, y: 30, rotate: -10 * way }}
          animate={
            still
              ? { rotate: -12 * way }
              : {
                  x: [22 * way, 0, 0, 0, 22 * way],
                  y: [26, 1, 0, 1, 26],
                  rotate: [-10 * way, -14 * way, -14 * way, -14 * way, -10 * way],
                  scale: [1, 1, 0.9, 1, 1],
                }
          }
          transition={still ? { duration: 0 } : loop}
        >
          <span className="rtl-flip block w-[80px]">
            <HoloHand />
          </span>
        </motion.div>
        {/* The readout, tied to the spot by a hairline. No wider than the room beside the hand on a 360 px phone. */}
        <span className="rtl-flip absolute end-0 top-0 block h-[62px] w-[44px]">
          <svg width="44" height="62" viewBox="0 0 44 62" fill="none">
            <path d="M39 9 14 44v18" stroke="#74d1ff" strokeOpacity="0.7" strokeWidth="1.2" />
            <circle cx="39" cy="9" r="2" fill="#74d1ff" />
          </svg>
        </span>
        <Readout className="absolute end-[18px] top-[61px] w-max max-w-[166px]">{words}</Readout>
      </div>
    </motion.div>
  );
}

/** Swipes up in the lower half of the pane it lies over. Without motion only the way up shows: a hand that stood still
 * there would cover what the person is reading. */
export function SwipeHand({ words }: { words: string }) {
  const still = useReducedMotion();
  const loop: Transition = { duration: 2.1, repeat: Infinity, ease: "easeInOut", times: [0, 0.14, 0.62, 0.8, 1], repeatDelay: 0.1 };
  return (
    <motion.div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex h-[340px] flex-col items-center justify-end pb-[92px]" {...fades}>
      {/* Only the foot steps back: what the person is reading above it stays readable. */}
      <div className="absolute inset-x-0 bottom-0 h-[200px]" style={{ background: "linear-gradient(to top, rgb(10 12 20 / 0.94) 52%, rgb(10 12 20 / 0))" }} />
      <div className="relative h-[156px] w-[80px]">
        {/* The way up: three marks that light one after another, and the comet the finger draws. */}
        {[0, 1, 2].map((i) => (
          <motion.svg
            key={i}
            className="absolute left-[18px]"
            style={{ bottom: (still ? 6 : 104) + i * 17 }}
            width="24"
            height="13"
            viewBox="0 0 24 13"
            fill="none"
            initial={{ opacity: 0.25 }}
            animate={still ? { opacity: 0.35 + i * 0.3 } : { opacity: [0.15, 1, 0.15] }}
            transition={still ? { duration: 0 } : { duration: 1.1, repeat: Infinity, repeatDelay: 1.1, delay: 0.35 + i * 0.16 }}
          >
            <path d="m3 11 9-8 9 8" stroke={["#74d1ff", "#adc6ff", "#e9b3ff"][i]} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </motion.svg>
        ))}
        {!still && (
          <motion.span
            className="absolute bottom-[92px] left-[27px] h-[104px] w-[5px] origin-bottom rounded-full"
            style={{ background: "linear-gradient(to top, rgb(116 209 255 / 0), rgb(116 209 255 / 0.55) 55%, #eafaff)" }}
            initial={{ scaleY: 0, opacity: 0 }}
            animate={{ scaleY: [0, 0, 1, 1, 1], opacity: [0, 1, 1, 0, 0] }}
            transition={loop}
          />
        )}
        {!still && (
          <motion.div
            className="absolute bottom-0 left-0"
            initial={{ y: 0, opacity: 0 }}
            animate={{ y: [6, 0, -104, -104, -104], opacity: [0, 1, 1, 0, 0], scale: [1.05, 0.96, 0.96, 1.03, 1.03] }}
            transition={loop}
          >
            <HoloHand />
          </motion.div>
        )}
      </div>
      <Readout className="relative mt-1">{words}</Readout>
    </motion.div>
  );
}

// ---- where to find it again ----

/** The comet's way, from the words down to the card under them. */
const DROP = "M4 15C22 1 46 8 47 50";

/** A line of the page, and a comet that falls from it to what comes under it. */
export function ArrowHint({ words, shown }: { words: string; shown: boolean }) {
  const still = useReducedMotion();
  const id = useId();
  const fall: Transition = { duration: 1.5, repeat: Infinity, repeatDelay: 0.35, ease: [0.45, 0, 0.7, 1] };
  return (
    <motion.div
      aria-hidden="true"
      className="overflow-hidden"
      initial={{ opacity: 0, height: "auto" }}
      animate={{ opacity: shown ? 1 : 0, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.42, ease }}
    >
      <div className="flex items-end justify-center gap-2 pt-1">
        <span className="pb-6 text-end font-display text-[16px] leading-snug text-text">{words}</span>
        <span className="rtl-flip shrink-0">
          <svg width="66" height="70" viewBox="0 0 66 70" fill="none">
            <defs>
              <linearGradient id={id} x1="4" y1="8" x2="48" y2="52" gradientUnits="userSpaceOnUse">
                <stop stopColor="#e9b3ff" />
                <stop offset="0.5" stopColor="#adc6ff" />
                <stop offset="1" stopColor="#74d1ff" />
              </linearGradient>
            </defs>
            <path d={DROP} stroke="#adc6ff" strokeOpacity="0.42" strokeWidth="1.5" strokeDasharray="1.5 5" strokeLinecap="round" />
            {shown && (
              <motion.path
                d={DROP}
                stroke={`url(#${id})`}
                strokeWidth="3"
                strokeLinecap="round"
                initial={{ pathLength: still ? 1 : 0.02, pathOffset: 0, opacity: still ? 1 : 0 }}
                animate={still ? { pathLength: 1 } : { pathLength: [0.02, 0.34, 0.02], pathOffset: [0, 0.4, 0.97], opacity: [0, 1, 1] }}
                transition={still ? { duration: 0 } : fall}
              />
            )}
            <path d="m37.5 42 9.5 9.5 9.5-9.5" stroke="#74d1ff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            {/* Where it lands. */}
            <g transform="translate(47 61)">
              {shown && [0, 0.22].map((delay) => (
                <motion.ellipse
                  key={delay}
                  rx="17"
                  ry="5.5"
                  stroke="#74d1ff"
                  strokeWidth="1.5"
                  initial={{ scale: 0.5, opacity: still ? 0.6 : 0 }}
                  animate={still ? { scale: 0.7, opacity: 0.6 } : { scale: [0.2, 0.2, 1], opacity: [0, 0.95, 0] }}
                  transition={still ? { duration: 0 } : { duration: 1.5, repeat: Infinity, repeatDelay: 0.35, times: [0, 0.45, 1], delay: 0.75 + delay, ease: "easeOut" }}
                />
              ))}
            </g>
          </svg>
        </span>
      </div>
    </motion.div>
  );
}

/** The guide's words, each in the language on screen. */
export const guideWords = {
  tap: () => t("Tap your TV"),
  swipe: () => t("Swipe up to see everything"),
  entry: () => t("Check any TV here, any time"),
};
