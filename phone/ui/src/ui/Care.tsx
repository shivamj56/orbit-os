// Settings › Look after the TV. The question it answers: why does the TV feel slow, and what can I do about it now? At
// rest: its memory and its storage as two small planets with their orbits, what is left open behind, and one button.
// The TV answers everything itself (Orbit Home's PhoneDesk), on the Wi-Fi and from anywhere alike.
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { haptic, tv, type Care, type Status } from "../bridge";
import { num, rich, t, tm, tn } from "../i18n";
import { openSetup } from "../setup/flow";
import { useWorld } from "../store";
import * as I from "./icons";
import { Press, Sheet, spring } from "./kit";
import { Chevron, Row, useIcon } from "./Sheets";

/** "780 MB", "1.4 GB", in the language on screen. */
export function sizeWords(mb: number): string {
  const big = mb >= 1000;
  return num(big ? mb / 1024 : Math.max(0, mb), { style: "unit", unit: big ? "gigabyte" : "megabyte", unitDisplay: "short", maximumFractionDigits: big ? 1 : 0 });
}

/** Storage this short keeps apps from updating: Android itself starts to complain at about 500 MB. */
export const storageLow = (s: Care["storage"]) => !!s && (s.free < 500 || s.free / Math.max(1, s.total) < 0.06);

/** Whole days since the TV started. */
export const daysUp = (minutes: number) => Math.floor(minutes / (24 * 60));

export function CareSheet({ open, onClose, status }: { open: boolean; onClose: () => void; status: Status }) {
  const { tv: state } = useWorld();
  const [care, setCare] = useState<Care | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [done, setDone] = useState<{ closed: number; freed: number } | null>(null);
  // The one run of "Close all" this sheet started: what was open and free before it.
  const before = useRef<{ open: number; free: number } | null>(null);
  const [closing, setClosing] = useState(false);

  const load = useCallback(() => {
    setError(null);
    return tv
      .care()
      .then((c) => {
        setCare(c);
        return c;
      })
      .catch((e: Error) => {
        setError(e.message);
        return null;
      });
  }, []);

  useEffect(() => {
    if (!open) return;
    setCare(null);
    setSure(false);
    setDone(null);
    setClosing(false);
    before.current = null;
    load();
  }, [open, load]);

  // While the TV closes them (about a second an app), it is asked how far it is.
  const busy = closing || !!care?.clearing;
  useEffect(() => {
    if (!open || !busy) return;
    const ask = window.setInterval(async () => {
      const now = await load();
      if (!now || now.clearing) return;
      window.clearInterval(ask);
      setClosing(false);
      const was = before.current;
      before.current = null;
      if (!was) return;
      haptic("success");
      setDone({ closed: Math.max(0, was.open - now.open.length), freed: Math.max(0, (now.memory?.free ?? 0) - was.free) });
    }, 1300);
    return () => window.clearInterval(ask);
  }, [open, busy, load]);

  const closeAll = async () => {
    if (!care || busy) return;
    before.current = { open: care.open.length, free: care.memory?.free ?? 0 };
    setSure(false);
    setClosing(true);
    try {
      setCare(await tv.care(true));
    } catch (e) {
      before.current = null;
      setClosing(false);
      setError((e as Error).message);
    }
  };

  const full = storageLow(care?.storage);
  const days = care ? daysUp(care.up) : 0;
  return (
    <Sheet open={open} onClose={onClose} title={t("Look after the TV")}>
      {error && !care ? (
        <div className="py-8 text-center">
          <p className="text-[14.5px] text-muted">{tm(error) || t("The TV did not answer.")}</p>
          <button type="button" onClick={() => load()} className="mt-3 h-11 rounded-full px-5 text-[14.5px] text-cyan">
            {t("Try again")}
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Orbit label={t("Memory")} free={care?.memory?.free} total={care?.memory?.total} low={!!care?.memory?.low} busy={busy} />
            <Orbit label={t("Storage")} free={care?.storage?.free} total={care?.storage?.total} low={full} />
          </div>

          {full && (
            <p role="status" className="mt-3 flex items-start gap-2.5 rounded-[18px] border border-rose/25 bg-rose/7 px-4 py-3 text-[13.5px] leading-snug text-text">
              <I.Alert size={18} className="mt-px shrink-0 text-rose" />
              {t("The TV's storage is nearly full. Apps stop updating then: remove one you do not use, in the TV's Settings.")}
            </p>
          )}
          {days >= 10 && (
            <p className="mt-3 flex items-start gap-2.5 rounded-[18px] bg-white/4 px-4 py-3 text-[13.5px] leading-snug text-muted">
              <I.Power size={17} className="mt-px shrink-0 text-cyan" />
              {tn(days, "Not restarted for {n} day. Unplugging the TV for a minute now and then keeps it quick.", "Not restarted for {n} days. Unplugging the TV for a minute now and then keeps it quick.")}
            </p>
          )}

          <section className="mt-6" aria-label={t("Left open on the TV")}>
            <div className="flex min-h-8 items-center justify-between px-1">
              <p className="text-[15.5px]">{t("Left open on the TV")}</p>
              {!!care?.open.length && <span className="tabular text-[13px] text-faint">{num(care.open.length)}</span>}
            </div>
            <AnimatePresence mode="popLayout" initial={false}>
              {!care ? (
                <motion.div key="wait" className="mt-2 flex gap-2.5" exit={{ opacity: 0 }}>
                  {[0, 1, 2].map((k) => (
                    <span key={k} className="h-14 w-24 shrink-0 animate-pulse rounded-[14px] bg-white/5" />
                  ))}
                </motion.div>
              ) : care.open.length ? (
                <motion.ul key="open" layout className="-mx-5 mt-2 flex gap-2.5 overflow-x-auto px-5 [scrollbar-width:none]">
                  <AnimatePresence initial={false}>
                    {care.open.map((a) => (
                      <motion.li key={a.pkg} layout exit={{ opacity: 0, scale: 0.8 }} transition={spring} className="w-24 shrink-0">
                        <OpenApp pkg={a.pkg} label={a.label} />
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </motion.ul>
              ) : (
                <motion.p key="none" className="mt-1.5 flex items-center gap-2 px-1 text-[14px] text-muted" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <I.Check size={17} className="text-mint" />
                  {done
                    ? done.freed >= 10
                      ? tn(done.closed, "Closed {n} app: {size} more free", "Closed {n} apps: {size} more free", { size: sizeWords(done.freed) })
                      : tn(done.closed, "Closed {n} app", "Closed {n} apps")
                    : t("Nothing is left open")}
                </motion.p>
              )}
            </AnimatePresence>

            {!!care?.open.length &&
              (sure && !busy ? (
                <div className="mt-4 rounded-[22px] bg-white/4 p-4">
                  <p className="text-[14px] leading-snug text-muted">{t("What is playing stops, and the TV goes back to Home. Apps that were closed open a little slower the next time.")}</p>
                  <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                    <Press label={t("Keep them open")} onPress={() => setSure(false)} className="glass h-12 rounded-full text-[14.5px]">
                      {t("Keep them open")}
                    </Press>
                    <Press label={t("Close all")} onPress={closeAll} feel="medium" className="h-12 rounded-full bg-text text-[14.5px] font-medium text-ink">
                      {t("Close all")}
                    </Press>
                  </div>
                </div>
              ) : (
                <Press label={t("Close all")} onPress={() => setSure(true)} disabled={busy} className="glass mt-4 h-12 w-full rounded-full text-[15px]">
                  {busy ? t("The TV is closing them…") : t("Close all")}
                </Press>
              ))}
          </section>

          <div className="mt-5 border-t border-white/6">
            <Row
              icon={<I.Apps size={20} />}
              title={t("Apps on the TV")}
              note={t("Switch off the ones nobody uses, or bring one back.")}
              onPress={() => {
                haptic("light");
                onClose();
                // A TV that was set up on the TV itself: the whole setup first, so that Undo knows what to put back.
                openSetup(state?.self ? "install" : "apps", status.tv);
              }}
            >
              <Chevron />
            </Row>
          </div>
        </>
      )}
    </Sheet>
  );
}

const R = 46;
const AROUND = 2 * Math.PI * R;

/** What is in use, as the path a small moon has come round its planet; the words inside say what is free. */
function Orbit({ label, free, total, low, busy = false }: { label: string; free?: number; total?: number; low: boolean; busy?: boolean }) {
  const known = free !== undefined && !!total;
  const used = known ? Math.min(1, Math.max(0.02, 1 - free / total)) : 0;
  const tint = low ? "#ff7a93" : "#74d1ff";
  return (
    <div
      role="img"
      aria-label={known ? t("{label}: {free} free of {total}", { label, free: sizeWords(free), total: sizeWords(total) }) : label}
      className="flex flex-col items-center rounded-[22px] border border-white/7 bg-white/[0.025] px-3 pt-4 pb-3.5"
    >
      <div className="relative grid h-[116px] w-[116px] place-items-center">
        <svg viewBox="0 0 116 116" className="absolute inset-0 -rotate-90" aria-hidden="true">
          <circle cx="58" cy="58" r={R} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="1.5" strokeDasharray="1.5 5" strokeLinecap="round" />
          <motion.circle
            cx="58"
            cy="58"
            r={R}
            fill="none"
            stroke={tint}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={AROUND}
            initial={{ strokeDashoffset: AROUND }}
            animate={{ strokeDashoffset: AROUND * (1 - used), opacity: known ? 1 : 0 }}
            transition={{ duration: 0.9, ease: [0.25, 1, 0.5, 1] }}
          />
        </svg>
        {/* The moon at the end of the way it has come; while apps close it runs on round the planet. */}
        <motion.span
          aria-hidden="true"
          className="absolute inset-0"
          initial={{ rotate: 0, opacity: 0 }}
          animate={{ rotate: busy ? [360 * used, 360 * used + 360] : 360 * used, opacity: known ? 1 : 0 }}
          transition={busy ? { rotate: { duration: 1.6, repeat: Infinity, ease: "linear" } } : { duration: 0.9, ease: [0.25, 1, 0.5, 1] }}
        >
          <span className="absolute left-1/2 h-[13px] w-[13px] -translate-x-1/2 rounded-full border-[2.5px] border-ink bg-text" style={{ top: 58 - R - 6.5 }} />
        </motion.span>
        <div className="relative text-center">
          {known ? (
            <span className="flex flex-col gap-1 text-[11.5px] leading-none text-faint">
              {rich(t("<b>{size}</b> free"), { b: (size) => <span className="tabular block font-display text-[21px] leading-none tracking-[-0.02em] text-text">{size}</span>, size: sizeWords(free) })}
            </span>
          ) : (
            <span className="block h-5 w-12 animate-pulse rounded-full bg-white/7" />
          )}
        </div>
      </div>
      <p className="mt-2 text-[14px]">{label}</p>
      <p className={`tabular text-[12px] ${low ? "text-rose" : "text-faint"}`}>{!known ? " " : low ? t("Nearly full") : t("of {total}", { total: sizeWords(total) })}</p>
    </div>
  );
}

function OpenApp({ pkg, label }: { pkg: string; label: string }) {
  const src = useIcon(pkg);
  const name = tm(label);
  return (
    <>
      <span className="relative block h-14 w-24 overflow-hidden rounded-[14px] border border-white/8 bg-white/5">
        {src ? (
          <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <span className="absolute inset-0 grid place-items-center font-display text-[22px] font-light text-muted">{src === "" ? (Array.from(name.trim())[0]?.toUpperCase() ?? "·") : ""}</span>
        )}
      </span>
      <span className="mt-1 block truncate px-0.5 text-[12px] text-muted">{name}</span>
    </>
  );
}
