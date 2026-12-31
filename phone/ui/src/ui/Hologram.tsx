// The compatibility page's drawings, all from one idea: this phone in the middle, and the home's TVs in orbit round it.
// A TV's own ring closes as far as its maker lets Orbit go: five parts, one for each thing Orbit does (compat.ts,
// Feature), lit or locked. SVG with gradients only, no filters: cheap on a mid-range phone, sharp on every one.
import { motion, useReducedMotion, useSpring, useTime, useTransform, type MotionValue } from "framer-motion";
import { useEffect, useId } from "react";
import type { CheckedTv, Verdict } from "../compat";

const ease = [0.25, 1, 0.5, 1] as const;
const CYAN = "#74d1ff";
const ICE = "#adc6ff";
const LILAC = "#e9b3ff";
const MINT = "#4be3a0";
const GOLD = "#ffe9b3";

/** How many of the five things Orbit does work on a TV (compat.ts, featuresOf). */
const LIT: Record<Verdict, number> = { on: 5, full: 5, remote: 3, unsure: 0 };

const rad = (deg: number) => (deg * Math.PI) / 180;
const at = (rx: number, ry: number, deg: number) => [rx * Math.cos(rad(deg)), ry * Math.sin(rad(deg))].map((v) => Math.round(v * 100) / 100);
/** Part of an ellipse round 0,0, clockwise from one angle to another: 0 is right, 90 is nearest the eye. */
function arc(rx: number, ry: number, from: number, to: number): string {
  const [x1, y1] = at(rx, ry, from);
  const [x2, y2] = at(rx, ry, to);
  return `M${x1} ${y1}A${rx} ${ry} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
}

const Ribbon = ({ id }: { id: string }) => (
  <linearGradient id={id} x1="0" y1="0" x2="1" y2="0">
    <stop stopColor={CYAN} />
    <stop offset="0.5" stopColor={ICE} />
    <stop offset="1" stopColor={LILAC} />
  </linearGradient>
);

/** This phone, drawn small, standing in the light. */
const PhoneMark = ({ ribbon, scale = 1 }: { ribbon: string; scale?: number }) => (
  <g transform={`scale(${scale})`}>
    <rect x="-11" y="-21" width="22" height="42" rx="6" fill="#0a1022" stroke={`url(#${ribbon})`} strokeWidth="1.8" />
    <circle cy="-5" r="4.6" fill="none" stroke={ICE} strokeWidth="1.3" />
    <circle cy="-5" r="1.3" fill="#fff" />
    <path d="M-3.5 13h7" stroke={ICE} strokeOpacity="0.7" strokeWidth="1.3" strokeLinecap="round" />
  </g>
);

// ---- the home, seen as a system ----

/** How far the plane of the orbits is tilted towards the eye. */
const TILT = 0.37;
/** The orbits, from the phone out: what can have everything is nearest. */
const LANES: { rx: number; of: Verdict[]; color: string; start: number; seconds: number }[] = [
  { rx: 66, of: ["on", "full"], color: MINT, start: 150, seconds: 64 },
  { rx: 108, of: ["remote"], color: CYAN, start: 28, seconds: 96 },
  { rx: 149, of: ["unsure"], color: "#9aa3b5", start: 205, seconds: 128 },
];
/** More TVs than this on one orbit would only crowd it: the list under it has them all. */
const PER_LANE = 5;
/** The light that sweeps the plane while Orbit looks: slices that fade behind its edge. */
const SWEEP = [0.36, 0.26, 0.18, 0.12, 0.07, 0.03];

function Satellite({ rx, start, seconds, color, time, still }: { rx: number; start: number; seconds: number; color: string; time: MotionValue<number>; still: boolean | null }) {
  // Another TV on the same orbit moves this one along: it glides to its new place.
  const from = useSpring(start, { stiffness: 50, damping: 16 });
  useEffect(() => from.set(start), [start]);
  const angle = useTransform([time, from], ([ms, deg]: number[]) => rad(deg) + (still ? 0 : (ms / (seconds * 1000)) * Math.PI * 2));
  const x = useTransform(angle, (a) => rx * Math.cos(a));
  const y = useTransform(angle, (a) => rx * TILT * Math.sin(a));
  const scale = useTransform(angle, (a) => 0.94 + 0.16 * Math.sin(a));
  const opacity = useTransform(angle, (a) => 0.8 + 0.2 * Math.sin(a));
  return (
    <motion.g style={{ x, y, scale, opacity }}>
      <motion.g initial={{ opacity: 0, scale: 0 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 18 }}>
        <circle r="17" fill={color} fillOpacity="0.1" />
        <circle r="17" fill="none" stroke={color} strokeOpacity="0.28" />
        <rect x="-11" y="-8" width="22" height="13.5" rx="2.6" fill="#070b17" stroke={color} strokeWidth="1.6" />
        <path d="M-4.5 9h9" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
      </motion.g>
    </motion.g>
  );
}

/** Every TV found, in orbit round this phone. While it looks, a light sweeps the plane. */
export function HomeSystem({ tvs, busy }: { tvs: CheckedTv[]; busy: boolean }) {
  const still = useReducedMotion();
  const time = useTime();
  const id = useId();
  return (
    <svg viewBox="0 0 340 172" className="mx-auto mt-2 block h-[clamp(124px,21vh,172px)] w-full" aria-hidden="true">
      <defs>
        <Ribbon id={id} />
        <radialGradient id={`${id}-deep`}>
          <stop stopColor={CYAN} stopOpacity="0.2" />
          <stop offset="0.55" stopColor="#5b7bd6" stopOpacity="0.08" />
          <stop offset="1" stopColor={CYAN} stopOpacity="0" />
        </radialGradient>
      </defs>
      <g transform="translate(170 88)">
        <g transform={`scale(1 ${TILT})`}>
          <circle r="166" fill={`url(#${id}-deep)`} />
          {busy && !still && (
            <motion.g animate={{ rotate: 360 }} transition={{ duration: 3.2, repeat: Infinity, ease: "linear" }}>
              {/* The whole circle, unpainted: the slices turn round its middle, not their own. */}
              <circle r="158" fill="none" />
              {SWEEP.map((light, i) => {
                const [x1, y1] = at(158, 158, -10 * (i + 1));
                const [x2, y2] = at(158, 158, -10 * i);
                return <path key={light} d={`M0 0L${x1} ${y1}A158 158 0 0 1 ${x2} ${y2}Z`} fill={CYAN} fillOpacity={light} />;
              })}
              <path d="M0 0H158" stroke="#dff4ff" strokeWidth="1.6" />
            </motion.g>
          )}
        </g>
        {LANES.map((lane) => (
          <ellipse key={lane.rx} rx={lane.rx} ry={lane.rx * TILT} fill="none" stroke={ICE} strokeOpacity="0.3" />
        ))}
        {/* The outer edge, marked off like an instrument. */}
        {Array.from({ length: 48 }, (_, i) => {
          const long = i % 4 === 0;
          const [x1, y1] = at(160, 160 * TILT, i * 7.5);
          const [x2, y2] = at(long ? 167 : 163.5, (long ? 167 : 163.5) * TILT, i * 7.5);
          return <path key={i} d={`M${x1} ${y1}L${x2} ${y2}`} stroke={ICE} strokeOpacity={long ? 0.6 : 0.28} />;
        })}
        {busy &&
          !still &&
          [0, 1].map((i) => (
            <motion.ellipse
              key={i}
              rx="150"
              ry={150 * TILT}
              fill="none"
              stroke={CYAN}
              initial={{ scale: 0.1, opacity: 0 }}
              animate={{ scale: [0.1, 1], opacity: [0.7, 0] }}
              transition={{ duration: 3.2, repeat: Infinity, delay: i * 1.6, ease: "easeOut" }}
            />
          ))}
        <g transform="translate(0 -8)">
          <PhoneMark ribbon={id} />
        </g>
        {LANES.flatMap((lane) => {
          const here = tvs.filter((tv) => lane.of.includes(tv.verdict)).slice(0, PER_LANE);
          return here.map((tv, i) => (
            <Satellite key={tv.address} rx={lane.rx} start={lane.start + (i * 360) / here.length} seconds={lane.seconds} color={lane.color} time={time} still={still} />
          ));
        })}
      </g>
    </svg>
  );
}

// ---- how much of Orbit a TV can have, as a ring ----

/** The ring's five parts from above: the first ones lit, the rest left dark. */
export function RingGauge({ verdict, size = 30 }: { verdict: Verdict; size?: number }) {
  const lit = LIT[verdict];
  const color = lit === 5 ? MINT : CYAN;
  return (
    <svg width={size} height={size} viewBox="-15 -15 30 30" fill="none" className="shrink-0" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <path
          key={i}
          d={arc(11.5, 11.5, -90 + i * 72 + 7, -90 + (i + 1) * 72 - 7)}
          stroke={i < lit ? color : verdict === "remote" ? GOLD : "#fff"}
          strokeOpacity={i < lit ? 1 : verdict === "remote" ? 0.4 : 0.2}
          strokeWidth="3"
          strokeLinecap="round"
        />
      ))}
      {lit === 5 && <path d="m-4.2.3 2.9 2.9 5.5-6" stroke={MINT} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
      {verdict === "remote" && (
        <g stroke={CYAN} strokeWidth="1.5" strokeLinecap="round">
          <rect x="-2.8" y="-5" width="5.6" height="10" rx="2.8" />
          <path d="M0-2.3v.01" strokeWidth="2" />
        </g>
      )}
      {verdict === "unsure" && <circle r="1.7" fill="#9aa3b5" />}
    </svg>
  );
}

/** A TV in the list: a small screen of light, in its answer's colour. */
export function ScreenMark({ verdict }: { verdict: Verdict }) {
  const color = LIT[verdict] === 5 ? MINT : verdict === "remote" ? CYAN : "#9aa3b5";
  return (
    <svg width="56" height="48" viewBox="0 0 56 48" fill="none" className="shrink-0" aria-hidden="true">
      <path d="M17 42 6 32h44L39 42z" fill={color} fillOpacity="0.13" />
      <ellipse cx="28" cy="42.5" rx="13" ry="2.8" fill={color} fillOpacity="0.4" />
      <rect x="4" y="4" width="48" height="28.5" rx="4.5" fill="#0a1226" stroke={color} strokeWidth="1.6" />
      <path d="M10 12.5V11a1.5 1.5 0 0 1 1.5-1.5H15M46 12.5V11a1.5 1.5 0 0 0-1.5-1.5H41M10 24v1.5A1.5 1.5 0 0 0 11.5 27H15M46 24v1.5a1.5 1.5 0 0 1-1.5 1.5H41" stroke={color} strokeOpacity="0.55" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

/** The same system, still and small, for the card that opens the page. */
export function SystemMark() {
  const id = useId();
  return (
    <svg width="52" height="44" viewBox="-26 -22 52 44" fill="none" className="shrink-0" aria-hidden="true">
      <defs>
        <Ribbon id={id} />
      </defs>
      <ellipse rx="24" ry="10.5" stroke={ICE} strokeOpacity="0.45" />
      <ellipse rx="14.5" ry="6.2" stroke={ICE} strokeOpacity="0.6" />
      <g transform="translate(0 -2.5)">
        <PhoneMark ribbon={id} scale={0.56} />
      </g>
      <circle cx="-19" cy="6.4" r="6" fill={MINT} fillOpacity="0.18" />
      <circle cx="-19" cy="6.4" r="2.7" fill={MINT} />
      <circle cx="20" cy="-5.8" r="5" fill={CYAN} fillOpacity="0.18" />
      <circle cx="20" cy="-5.8" r="2.3" fill={CYAN} />
    </svg>
  );
}

// ---- one TV, as a hologram ----

const RX = 148;
const RY = 45;
/** The ring's five parts, nearest first, cut where it passes behind the TV: [from, to, behind it?]. */
const PARTS: [number, number, boolean][][] = [
  [[58, 122, false]],
  [[130, 180, false], [180, 194, true]],
  [[-14, 0, true], [0, 50, false]],
  [[202, 266, true]],
  [[274, 338, true]],
];
/** Where a locked part shows its lock: beside the TV, not hidden behind it. */
const LOCKS = [213, 327];

const LockMark = ({ x, y, delay }: { x: number; y: number; delay: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <motion.g initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 380, damping: 20, delay }}>
      <circle r="13" fill="#12131f" stroke={GOLD} strokeOpacity="0.75" strokeWidth="1.4" />
      <rect x="-5" y="-1.2" width="10" height="7" rx="2" fill="none" stroke={GOLD} strokeWidth="1.5" />
      <path d="M-2.9-1.2v-1.7a2.9 2.9 0 0 1 5.8 0v1.7" fill="none" stroke={GOLD} strokeWidth="1.5" strokeLinecap="round" />
    </motion.g>
  </g>
);

/**
 * The TV in the middle of its ring. All five parts lit: the light goes all the way round. Three lit: this phone goes to
 * and fro on them, and turns back at the maker's locks.
 */
export function TvHologram({ verdict, label, system }: { verdict: Verdict; label: string; system: string | null }) {
  const still = useReducedMotion();
  const id = useId();
  const time = useTime();
  const lit = LIT[verdict];
  const whole = lit === 5;
  const angle = useTransform(time, (ms) => {
    if (still) return rad(90);
    if (whole) return rad(90) + (ms / 9000) * Math.PI * 2;
    // From one lock to the other and back, slowing as it turns.
    return rad(90) + rad(98) * Math.sin((ms / 7000) * Math.PI * 2);
  });
  const x = useTransform(angle, (a) => RX * Math.cos(a));
  const y = useTransform(angle, (a) => RY * Math.sin(a));
  const near = useTransform(angle, (a) => (Math.sin(a) >= 0 ? 1 : 0));
  const far = useTransform(angle, (a) => (Math.sin(a) < 0 ? 0.55 : 0));
  const upright = whole ? 0 : 7;

  const ring = (behind: boolean) =>
    PARTS.flatMap((part, i) =>
      part
        .filter(([, , back]) => back === behind)
        .map(([from, to]) => {
          const on = i < lit;
          return (
            <motion.path
              key={`${i}-${from}`}
              d={arc(RX, RY, from, to)}
              fill="none"
              stroke={on ? `url(#${id})` : verdict === "remote" ? GOLD : ICE}
              strokeWidth={on ? (behind ? 2.4 : 3.2) : 1.6}
              strokeLinecap="round"
              strokeDasharray={on ? undefined : "1.5 6"}
              strokeOpacity={on ? (behind ? 0.6 : 1) : 0.6}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.35, delay: 0.25 + i * 0.13 }}
            />
          );
        }),
    );

  return (
    <svg viewBox="0 0 340 214" className="mx-auto mt-1 block h-[clamp(168px,26vh,214px)] w-full" aria-hidden="true">
      <defs>
        <Ribbon id={id} />
        <linearGradient id={`${id}-edge`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#e2f6ff" />
          <stop offset="0.35" stopColor={CYAN} stopOpacity="0.85" />
          <stop offset="1" stopColor={LILAC} stopOpacity="0.7" />
        </linearGradient>
        <linearGradient id={`${id}-glass`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#17335f" stopOpacity="0.96" />
          <stop offset="0.55" stopColor="#0c1530" stopOpacity="0.96" />
          <stop offset="1" stopColor="#1b1638" stopOpacity="0.96" />
        </linearGradient>
        <linearGradient id={`${id}-cone`} x1="0" y1="1" x2="0" y2="0">
          <stop stopColor={CYAN} stopOpacity="0.34" />
          <stop offset="1" stopColor={CYAN} stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${id}-light`}>
          <stop stopColor="#fff" />
          <stop offset="0.35" stopColor={CYAN} stopOpacity="0.8" />
          <stop offset="1" stopColor={CYAN} stopOpacity="0" />
        </radialGradient>
        <pattern id={`${id}-lines`} width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M0 .5h4" stroke={ICE} strokeOpacity="0.13" />
        </pattern>
      </defs>

      {/* What throws the picture: a plate of light, and its beam. */}
      <path d="M134 196 92 132h156l-42 64z" fill={`url(#${id}-cone)`} />
      <ellipse cx="170" cy="197" rx="46" ry="8.5" fill="#0a1022" stroke={`url(#${id})`} strokeWidth="1.5" />
      <ellipse cx="170" cy="197" rx="28" ry="4.6" fill={CYAN} fillOpacity="0.35" />

      <g transform="translate(170 92) rotate(-7)">
        {ring(true)}
        <motion.g style={{ x, y, opacity: far }}>{whole ? <circle r="10" fill={`url(#${id}-light)`} /> : lit > 0 && <g transform={`rotate(${upright})`}><PhoneMark ribbon={id} scale={0.62} /></g>}</motion.g>
      </g>

      {/* The TV: built up line by line, from the plate upwards. */}
      <motion.g
        initial={{ opacity: 0, clipPath: "inset(100% -3% -3% -3%)" }}
        animate={{ opacity: 1, clipPath: "inset(-3% -3% -3% -3%)" }}
        transition={{ duration: 0.7, ease }}
      >
        <rect x="84" y="36" width="172" height="102" rx="9" fill={`url(#${id}-glass)`} />
        <rect x="84" y="36" width="172" height="102" rx="9" fill={`url(#${id}-lines)`} />
        <rect x="84" y="36" width="172" height="102" rx="9" fill="none" stroke={`url(#${id}-edge)`} strokeWidth="1.6" />
        <path d="M96 48v-3.5a3 3 0 0 1 3-3h9M244 48v-3.5a3 3 0 0 0-3-3h-9M96 126v3.5a3 3 0 0 0 3 3h9M244 126v3.5a3 3 0 0 1-3 3h-9" fill="none" stroke="#dff4ff" strokeOpacity="0.55" strokeWidth="1.3" strokeLinecap="round" />
        <text x="170" y={system ? 88 : 95} textAnchor="middle" fill="#f2f8ff" fontSize="25" style={{ fontFamily: "var(--font-display)", fontWeight: 400 }}>
          {label}
        </text>
        {system && (
          <text x="170" y="109" textAnchor="middle" fill={CYAN} fontSize="12.5" style={{ fontFamily: "var(--font-sans)", fontWeight: 500 }}>
            {system}
          </text>
        )}
      </motion.g>

      <g transform="translate(170 92) rotate(-7)">
        {ring(false)}
        <motion.g style={{ x, y, opacity: near }}>
          {whole ? (
            <>
              <circle r="17" fill={`url(#${id}-light)`} />
              <circle r="3.6" fill="#fff" />
            </>
          ) : (
            lit > 0 && (
              <>
                <circle r="24" fill={`url(#${id}-light)`} fillOpacity="0.4" />
                <g transform={`rotate(${upright})`}>
                  <PhoneMark ribbon={id} scale={0.74} />
                </g>
              </>
            )
          )}
        </motion.g>
        {verdict === "remote" &&
          LOCKS.map((deg, i) => {
            const [lx, ly] = at(RX, RY, deg);
            return <LockMark key={deg} x={lx} y={ly} delay={0.75 + i * 0.12} />;
          })}
      </g>
    </svg>
  );
}
