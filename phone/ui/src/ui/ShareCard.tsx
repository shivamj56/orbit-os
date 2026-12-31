// What was shared to Orbit on its way to the TV (share.ts): a small island at the top, as the TV has for its own news. A
// light runs from this phone to the TV while the link travels, and stays on the TV once it is there.
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useId } from "react";
import { dropShare, shareAgain, shareLabel, useShare, type Share } from "../share";
import { t, tm } from "../i18n";
import { Close } from "./icons";
import { Press, spring } from "./kit";

const CYAN = "#74d1ff";
const LILAC = "#e9b3ff";
const MINT = "#4be3a0";
const ROSE = "#ff7a93";

/** This phone, the way between, and the TV: 72 x 32. */
function Beam({ step }: { step: Share["step"] }) {
  const still = useReducedMotion();
  const id = useId();
  const there = step === "sent";
  const edge = there ? MINT : step === "failed" ? ROSE : LILAC;
  return (
    <svg width="72" height="32" viewBox="0 0 72 32" className="shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="16" y1="0" x2="42" y2="0" gradientUnits="userSpaceOnUse">
          <stop stopColor={CYAN} />
          <stop offset="1" stopColor={edge} />
        </linearGradient>
      </defs>
      <rect x="1.5" y="6" width="11" height="20" rx="3.2" fill="none" stroke={CYAN} strokeWidth="1.6" />
      <path d="M5.5 22.6h3" stroke={CYAN} strokeWidth="1.4" strokeLinecap="round" />
      <path d="M17 16h22" stroke={`url(#${id})`} strokeWidth="1.6" strokeLinecap="round" strokeDasharray={there ? undefined : "0.1 5"} strokeOpacity={there ? 1 : 0.65} />
      {(step === "sending" || step === "waiting") && !still && (
        <motion.circle
          cy="16"
          r="2.4"
          fill="#fff"
          initial={{ cx: 17, opacity: 0 }}
          animate={{ cx: [17, 39], opacity: [0, 1, 1, 0] }}
          transition={{ duration: step === "sending" ? 0.9 : 2.2, repeat: Infinity, ease: "easeInOut" }}
        />
      )}
      <rect x="43.5" y="5.5" width="27" height="17.5" rx="3.4" fill={there ? "rgba(75,227,160,0.14)" : "none"} stroke={edge} strokeWidth="1.6" />
      <path d="M52 27h10" stroke={edge} strokeWidth="1.6" strokeLinecap="round" />
      {there && (
        <motion.path
          d="m52.6 14.4 3 3 5.8-6.2"
          fill="none"
          stroke={MINT}
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: still ? 1 : 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.32, ease: "easeOut" }}
        />
      )}
      {step === "failed" && <path d="m54 11.2 6 6m0-6-6 6" stroke={ROSE} strokeWidth="1.8" strokeLinecap="round" />}
    </svg>
  );
}

function words(share: Exclude<Share, { step: "none" }>): [string, string] {
  const label = shareLabel(share.shared);
  switch (share.step) {
    case "waiting":
      return [t("Waiting for your TV"), t("It opens as soon as the TV answers.")];
    case "sending":
      return [t("Opening on the TV"), label];
    case "sent":
      return [t("On the TV now"), share.waits ? t("If the TV waits for OK, tap the globe on the remote.") : label];
    case "failed":
      return [t("The TV did not open it"), tm(share.error)];
  }
}

export function ShareCard() {
  const share = useShare();
  return (
    <AnimatePresence>
      {share.step !== "none" && (
        <motion.div
          key="share"
          role="status"
          className="glass-strong absolute inset-x-3 top-[max(12px,calc(var(--inset-top)+6px))] z-50 mx-auto flex max-w-[420px] items-center gap-3 rounded-[24px] py-2.5 pr-2 pl-4"
          initial={{ opacity: 0, y: -28, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -22, scale: 0.96 }}
          transition={spring}
        >
          <Beam step={share.step} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14.5px] font-medium">{words(share)[0]}</span>
            <span className="line-clamp-2 text-[12.5px] leading-snug text-muted">{words(share)[1]}</span>
          </span>
          {share.step === "failed" && (
            <Press label={t("Try again")} onPress={shareAgain} className="h-10 shrink-0 rounded-full bg-text px-3.5 text-[13.5px] font-medium text-ink">
              {t("Try again")}
            </Press>
          )}
          <Press label={t("Close")} onPress={dropShare} feel={null} className="h-10 w-10 shrink-0 rounded-full text-faint">
            <Close size={17} />
          </Press>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
