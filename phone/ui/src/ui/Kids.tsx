// Settings › Kids' time. The question it answers: how much longer, and who may open what? The TV keeps the clock and
// shows its own lock (Orbit Home's KidsGuard); here a grown-up starts a time, gives a little more, sets the measure for
// every day and the night, and chooses the apps that ask for the PIN. It works from anywhere, like the remote.
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { haptic, tv, type AppEntry, type BridgeError, type KidsChange, type KidsTime, type Status } from "../bridge";
import { currentLanguage, mark, num, rich, t, tm, tn } from "../i18n";
import { ORBIT_HOMES } from "../setup/plan";
import * as I from "./icons";
import { Press, Sheet, spring } from "./kit";
import { Chevron, Row, Toggle, useIcon } from "./Sheets";

const PIN_KEY = "orbit-kids-pin";
const savedPin = () => {
  try {
    return localStorage.getItem(PIN_KEY) ?? "";
  } catch {
    return "";
  }
};
const savePin = (pin: string) => {
  try {
    if (pin) localStorage.setItem(PIN_KEY, pin);
    else localStorage.removeItem(PIN_KEY);
  } catch {
    /* asked again next time */
  }
};

/** "1 h 30 min", "45 min": a length of time as people say it. */
export function lengthWords(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return t("{n} min", { n: m });
  return m ? t("{h} h {m} min", { h, m }) : tn(h, "{n} hour", "{n} hours");
}

const WHY: Record<string, string> = {
  session: mark("The time you gave is up"),
  daily: mark("Today's limit is reached"),
  night: mark("It is night"),
};

type View = "main" | "apps" | "newPin" | "changePin";

export function KidsSheet({ open, onClose, status }: { open: boolean; onClose: () => void; status: Status }) {
  const [kids, setKids] = useState<KidsTime | null>(null);
  const [pin, setPin] = useState(savedPin);
  const [view, setView] = useState<View>("main");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** What waits for the right PIN. */
  const waiting = useRef<KidsChange | null>(null);
  const [asking, setAsking] = useState(false);

  /** The error on the sheet is from looking at how it stands, not from a change: the next look that works takes it away. */
  const missed = useRef(false);

  const load = useCallback(
    () =>
      tv
        .kids()
        .then((now) => {
          setKids(now);
          if (missed.current) setError(null);
          missed.current = false;
        })
        .catch((e: Error) => {
          missed.current = true;
          setError(e.message);
        }),
    [],
  );
  useEffect(() => {
    if (!open) return;
    setKids(null);
    setError(null);
    setView("main");
    setAsking(false);
    setPin(savedPin());
    load();
    const again = window.setInterval(load, 10_000);
    return () => window.clearInterval(again);
  }, [open, load]);

  const askPin = (what: KidsChange) => {
    waiting.current = what;
    // A new PIN has its own page, which would stay in front of the question.
    if (what.newPin) setView("main");
    setAsking(true);
  };
  const change = async (what: KidsChange, with_ = pin): Promise<boolean> => {
    if (busy) return false;
    if (kids?.pin && !with_ && !what.forget) {
      askPin(what);
      return false;
    }
    setBusy(true);
    setError(null);
    missed.current = false;
    try {
      setKids(await tv.kids({ ...what, ...(kids?.pin && with_ ? { pin: with_ } : {}) }));
      haptic("success");
      if (what.newPin) {
        savePin(what.newPin);
        setPin(what.newPin);
      } else if (with_) {
        savePin(with_);
        setPin(with_);
      }
      setAsking(false);
      waiting.current = null;
      return true;
    } catch (e) {
      haptic("error");
      const refused = (e as BridgeError).status;
      setError((e as Error).message);
      if (refused === 403) {
        // The PIN was changed on another phone, or typed wrong: this phone's copy is no use.
        savePin("");
        setPin("");
        askPin(what);
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  const title = view === "apps" ? t("Apps that ask for the PIN") : t("Kids' time");
  const wrong = (
    <AnimatePresence initial={false}>
      {error && (
        <motion.p role="alert" className="pt-2 text-center text-[13.5px] leading-snug text-rose" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
          {tm(error) || t("The TV did not take that.")}
        </motion.p>
      )}
    </AnimatePresence>
  );

  let body: React.ReactNode;
  if (!kids) {
    body = error ? (
      <div className="py-10 text-center">
        {wrong}
        <button type="button" onClick={() => { setError(null); load(); }} className="mt-3 h-11 rounded-full px-5 text-[14.5px] text-cyan">
          {t("Try again")}
        </button>
      </div>
    ) : (
      <div className="grid h-[320px] place-items-center">
        <SleepingPlanet awake={false} />
      </div>
    );
  } else if (view === "newPin" || view === "changePin") {
    body = <NewPin busy={busy} onDone={async (next) => (await change({ newPin: next })) && setView("main")} onBack={() => setView("main")} />;
  } else if (!kids.pin) {
    body = <Welcome onStart={() => setView("newPin")} />;
  } else if (asking) {
    body = (
      <AskPin
        busy={busy}
        forgetAt={kids.forgetAt}
        onPin={(typed) => change(waiting.current ?? {}, typed)}
        onForget={() => change({ forget: true })}
        onBack={() => {
          setAsking(false);
          setError(null);
          waiting.current = null;
        }}
      />
    );
  } else if (view === "apps") {
    body = <LockedApps kids={kids} onChange={(apps) => change({ apps })} />;
  } else {
    body = <Main kids={kids} busy={busy} change={change} onApps={() => setView("apps")} onPin={() => setView("changePin")} />;
  }

  return (
    <Sheet
      open={open}
      onClose={view === "apps" ? () => setView("main") : onClose}
      title={title}
      tall={view === "apps"}
    >
      <div className="mx-auto w-full max-w-[420px]">
        {kids && wrong}
        {body}
        {kids?.pin && !asking && view === "main" && status.via === "cloud" && <p className="mt-4 px-1 text-[12.5px] text-faint">{t("This works from anywhere, not only at home.")}</p>}
      </div>
    </Sheet>
  );
}

// ---- how it stands, and what to do about it ----

function Main({ kids, busy, change, onApps, onPin }: { kids: KidsTime; busy: boolean; change: (what: KidsChange) => Promise<boolean>; onApps: () => void; onPin: () => void }) {
  const over = kids.over;
  const running = kids.left !== null;
  const [sure, setSure] = useState(false);
  return (
    <>
      <div className="relative overflow-hidden rounded-[26px] border border-white/8 bg-[linear-gradient(160deg,#0d1226,#191535)] px-5 pt-5 pb-4">
        <div className="flex items-center gap-4">
          <SleepingPlanet awake={!over} size={92} />
          <div className="min-w-0 flex-1" role="status">
            <p className="font-display text-[26px] leading-tight tracking-[-0.02em]">
              {over ? t("The TV is asleep") : running ? lengthWords(kids.left!) : kids.free ? t("No limit today") : t("No limit now")}
            </p>
            <p className="mt-1 text-[13px] leading-snug text-muted">
              {over ? t(WHY[over]) : running ? t("That much TV is left. Then it says good night.") : kids.free ? t("Tomorrow the limits are back.") : t("Start a time, or set a limit for every day.")}
            </p>
          </div>
        </div>
        {(over || running) && (
          <div className="mt-4 grid grid-cols-3 gap-2">
            <Chip onPress={() => change({ more: 15 })} disabled={busy}>{t("+{n} min", { n: 15 })}</Chip>
            <Chip onPress={() => change({ more: 30 })} disabled={busy}>{t("+{n} min", { n: 30 })}</Chip>
            {over ? (
              <Chip onPress={() => change({ free: true })} disabled={busy}>{t("No limit today")}</Chip>
            ) : (
              <Chip onPress={() => change({ stop: true })} disabled={busy}>{t("Stop now")}</Chip>
            )}
          </div>
        )}
      </div>

      {/* Said on the TV's lock by anyone with its remote, a child too: here it is seen without being asked for the PIN. */}
      {kids.forgetAt !== null && (
        <p className="mt-3 rounded-[18px] bg-white/4 px-4 py-3 text-[13px] leading-snug text-muted" role="status">
          {pinGoes(kids.forgetAt)}
        </p>
      )}

      <Heading>{t("Start a time")}</Heading>
      <div className="grid grid-cols-5 gap-2">
        {[15, 30, 45, 60, 90].map((n) => (
          <Press key={n} label={t("{n} min", { n })} onPress={() => change({ start: n })} disabled={busy} feel="medium" className="glass h-14 rounded-[18px]">
            {/* The number large, over the word: in the order the language has them. */}
            <span className="tabular flex flex-col text-center text-[11px] leading-tight text-faint">
              {rich(t("{n} min"), { n: () => <span className="block text-[18px] text-text">{num(n)}</span> })}
            </span>
          </Press>
        ))}
      </div>
      <p className="mt-2 px-1 text-[12.5px] leading-snug text-faint">
        {kids.session !== null && kids.session > 0 ? (
          <button type="button" onClick={() => change({ end: true })} className="min-h-9 text-cyan">
            {t("Cancel: do not stop the TV")}
          </button>
        ) : (
          t("Then the TV says good night, and only your PIN opens it again.")
        )}
      </p>

      <div className="mt-4 divide-y divide-white/6">
        <div className="py-3.5">
          <button type="button" role="switch" aria-checked={kids.daily.on} onClick={() => change({ daily: { on: !kids.daily.on } })} disabled={busy} className="flex w-full items-center justify-between gap-4 text-left">
            <span className="min-w-0">
              <span className="block text-[15.5px]">{t("Every day")}</span>
              <span className="mt-0.5 block text-[12.5px] leading-snug text-faint">{kids.daily.used > 0 ? t("{time} watched today, whoever watched", { time: lengthWords(kids.daily.used) }) : t("A limit for the whole day, whoever watches")}</span>
            </span>
            <Toggle on={kids.daily.on} />
          </button>
          {kids.daily.on && (
            <div className="mt-3 flex items-center justify-between rounded-full bg-white/4 p-1">
              <Press label={`−${t("{n} min", { n: kids.daily.minutes > 60 ? 30 : 15 })}`} onPress={() => change({ daily: { minutes: Math.max(15, kids.daily.minutes - (kids.daily.minutes > 60 ? 30 : 15)) } })} disabled={busy || kids.daily.minutes <= 15} className="glass h-10 w-14 rounded-full">
                <I.Minus size={18} />
              </Press>
              <span className="tabular text-[16px]" aria-live="polite">{lengthWords(kids.daily.minutes)}</span>
              <Press label={t("+{n} min", { n: kids.daily.minutes >= 60 ? 30 : 15 })} onPress={() => change({ daily: { minutes: Math.min(600, kids.daily.minutes + (kids.daily.minutes >= 60 ? 30 : 15)) } })} disabled={busy || kids.daily.minutes >= 600} className="glass h-10 w-14 rounded-full">
                <I.Plus size={18} />
              </Press>
            </div>
          )}
        </div>
        <div className="py-3.5">
          <button type="button" role="switch" aria-checked={kids.night.on} onClick={() => change({ night: { on: !kids.night.on } })} disabled={busy} className="flex w-full items-center justify-between gap-4 text-left">
            <span className="min-w-0">
              <span className="block text-[15.5px]">{t("At night")}</span>
              <span className="mt-0.5 block text-[12.5px] leading-snug text-faint">{t("The TV sleeps while the children do")}</span>
            </span>
            <Toggle on={kids.night.on} />
          </button>
          {kids.night.on && (
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <Clock label={t("From")} value={kids.night.from} onChange={(from) => change({ night: { from } })} />
              <Clock label={t("Until")} value={kids.night.to} onChange={(to) => change({ night: { to } })} />
            </div>
          )}
        </div>
        <Row
          icon={<I.Lock size={19} />}
          title={t("Apps that ask for the PIN")}
          note={kids.apps.length ? tn(kids.apps.length, "{n} app, and the TV's Settings and app store", "{n} apps, and the TV's Settings and app store") : t("None yet. The TV's Settings and app store ask too, while anything here is on.")}
          onPress={onApps}
        >
          <Chevron />
        </Row>
        <Row title={t("Change the PIN")} onPress={onPin}>
          <Chevron />
        </Row>
        <div className="py-3.5">
          {sure ? (
            <div className="rounded-[20px] bg-white/4 p-4">
              <p className="text-[14px] leading-snug text-muted">{t("The PIN and every limit go, and everyone can watch again.")}</p>
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <Press label={t("Keep it")} onPress={() => setSure(false)} className="glass h-11 rounded-full text-[14.5px]">{t("Keep it")}</Press>
                <Press label={t("Switch it off")} onPress={() => change({ off: true })} disabled={busy} feel="medium" className="h-11 rounded-full border border-rose/40 text-[14.5px] text-rose">{t("Switch it off")}</Press>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setSure(true)} className="min-h-9 text-[14.5px] text-rose">{t("Switch Kids' time off")}</button>
          )}
        </div>
      </div>
    </>
  );
}

const Heading = ({ children }: { children: React.ReactNode }) => <h3 className="mt-6 mb-2.5 px-1 text-[15.5px] font-normal">{children}</h3>;

function Chip({ children, onPress, disabled }: { children: string; onPress: () => void; disabled: boolean }) {
  return (
    <Press label={children} onPress={onPress} disabled={disabled} feel="medium" className="min-h-11 rounded-full bg-white/10 px-2 py-1.5 text-[14px] leading-tight">
      {children}
    </Press>
  );
}

function Clock({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="glass flex h-[58px] flex-col justify-center rounded-[18px] px-4">
      <span className="text-[11.5px] leading-none text-faint">{label}</span>
      <input
        type="time"
        value={value}
        onChange={(e) => /^\d{2}:\d{2}$/.test(e.target.value) && e.target.value !== value && onChange(e.target.value)}
        className="tabular mt-1.5 w-full min-w-0 bg-transparent text-[17px] leading-none focus:outline-none"
      />
    </label>
  );
}

// ---- the first time, and the PIN ----

function Welcome({ onStart }: { onStart: () => void }) {
  return (
    <div className="pt-1 pb-2 text-center">
      <div className="mx-auto grid h-[170px] place-items-center rounded-[26px] bg-[linear-gradient(160deg,#0d1226,#191535)]">
        <SleepingPlanet awake={false} size={126} />
      </div>
      <p className="mx-auto mt-5 max-w-[320px] font-display text-[23px] leading-snug font-normal tracking-[-0.01em]">{t("The TV says good night, so you don't have to")}</p>
      <ul className="mx-auto mt-4 flex max-w-[330px] flex-col gap-2.5 text-left text-[14px] leading-snug text-muted">
        {[t("Half an hour, then it stops; ten minutes before, it says so"), t("A limit for every day, and quiet at night"), t("Apps that open only with your PIN")].map((line) => (
          <li key={line} className="flex gap-2.5">
            <I.Check size={17} className="mt-0.5 shrink-0 text-mint" />
            {line}
          </li>
        ))}
      </ul>
      <Press label={t("Choose a PIN")} onPress={onStart} feel="medium" className="mt-6 h-[52px] w-full rounded-full bg-text text-[15.5px] font-medium text-ink">
        {t("Choose a PIN")}
      </Press>
    </div>
  );
}

function NewPin({ busy, onDone, onBack }: { busy: boolean; onDone: (pin: string) => void; onBack: () => void }) {
  const [first, setFirst] = useState("");
  const [differs, setDiffers] = useState(false);
  return (
    <>
      <PinPad
        key={first ? "again" : "first"}
        ask={differs ? t("They were not the same. Once more") : first ? t("The same four digits again") : t("Four digits only grown-ups know")}
        busy={busy}
        onPin={(typed) => {
          if (!first) {
            setDiffers(false);
            setFirst(typed);
          } else if (typed === first) onDone(typed);
          else {
            haptic("error");
            setFirst("");
            setDiffers(true);
          }
        }}
      />
      <button type="button" onClick={onBack} className="mx-auto mt-3 block h-11 px-5 text-[14.5px] text-muted">
        {t("Back")}
      </button>
    </>
  );
}

/** Somebody said that the PIN was forgotten: when it goes. Whoever types it once more keeps it. */
const pinGoes = (at: number) =>
  t("The PIN goes away by itself on {when}, and the limits with it.", {
    when: new Date(at).toLocaleString(currentLanguage().code, { weekday: "short", hour: "2-digit", minute: "2-digit" }),
  });

function AskPin({ busy, forgetAt, onPin, onForget, onBack }: { busy: boolean; forgetAt: number | null; onPin: (pin: string) => void; onForget: () => void; onBack: () => void }) {
  const [forgot, setForgot] = useState(false);
  return (
    <>
      <PinPad ask={t("Your PIN")} busy={busy} onPin={onPin} />
      {forgetAt ? (
        <p className="mt-4 text-center text-[13px] leading-snug text-muted">{pinGoes(forgetAt)}</p>
      ) : forgot ? (
        <div className="mt-4 rounded-[20px] bg-white/4 p-4">
          <p className="text-[13.5px] leading-snug text-muted">{t("A day from now the PIN goes away by itself, and the limits with it. The TV says so on its lock, so nobody does this in secret.")}</p>
          <button type="button" onClick={onForget} disabled={busy} className="mt-2 min-h-10 text-[14.5px] text-cyan">
            {t("Take the PIN away in a day")}
          </button>
        </div>
      ) : (
        <div className="mt-3 flex justify-center gap-2">
          <button type="button" onClick={onBack} className="h-11 px-4 text-[14.5px] text-muted">{t("Back")}</button>
          <button type="button" onClick={() => setForgot(true)} className="h-11 px-4 text-[14.5px] text-cyan">{t("I forgot it")}</button>
        </div>
      )}
    </>
  );
}

function PinPad({ ask, busy, onPin }: { ask: string; busy: boolean; onPin: (pin: string) => void }) {
  const [typed, setTyped] = useState("");
  const add = (d: string) => {
    if (busy || typed.length >= 4) return;
    const next = typed + d;
    setTyped(next);
    if (next.length === 4) {
      window.setTimeout(() => {
        onPin(next);
        setTyped("");
      }, 160);
    }
  };
  // A keyboard types it too.
  const keys = useRef(add);
  keys.current = add;
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) keys.current(e.key);
      else if (e.key === "Backspace") setTyped((s) => s.slice(0, -1));
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);
  return (
    <div className="pt-2">
      <p className="text-center text-[15px] text-muted" aria-live="polite">{ask}</p>
      <div className="mt-4 flex justify-center gap-4" role="img" aria-label={t("{n} of 4 digits", { n: typed.length })}>
        {[0, 1, 2, 3].map((i) => (
          <motion.span key={i} className={`h-3.5 w-3.5 rounded-full border ${i < typed.length ? "border-text bg-text" : "border-white/40"}`} animate={{ scale: i === typed.length - 1 ? [1.35, 1] : 1 }} transition={{ duration: 0.18 }} />
        ))}
      </div>
      <div className="mx-auto mt-6 grid max-w-[276px] grid-cols-3 gap-3.5">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((d) =>
          d === "" ? (
            <span key="gap" />
          ) : (
            <Press key={d} label={d === "del" ? t("Delete") : d} onPress={() => (d === "del" ? setTyped((s) => s.slice(0, -1)) : add(d))} quick disabled={busy} className={`mx-auto h-[72px] w-[72px] rounded-full ${d === "del" ? "" : "glass"}`}>
              {d === "del" ? <I.Back size={22} /> : <span className="font-display text-[27px] font-light">{num(Number(d))}</span>}
            </Press>
          ),
        )}
      </div>
    </div>
  );
}

// ---- which apps ask ----

function LockedApps({ kids, onChange }: { kids: KidsTime; onChange: (apps: string[]) => void }) {
  const [apps, setApps] = useState<AppEntry[] | null>(null);
  useEffect(() => {
    tv.apps().then((all) => setApps(all.filter((a) => !ORBIT_HOMES.has(a.pkg)))).catch(() => setApps([]));
  }, []);
  // The locked ones first, as they were when the list opened: a row does not jump away under the finger.
  const [before] = useState(() => new Set(kids.apps));
  const sorted = useMemo(() => [...(apps ?? [])].sort((a, b) => Number(before.has(b.pkg)) - Number(before.has(a.pkg))), [apps, before]);
  return (
    <>
      <p className="px-1 text-[13.5px] leading-snug text-muted">{t("Whoever opens one of these on the TV is asked for the PIN first. The TV's Settings and its app store ask too.")}</p>
      {!apps && <p className="py-10 text-center text-[14px] text-faint">{t("Asking the TV…")}</p>}
      <ul className="mt-2 divide-y divide-white/6">
        {sorted.map((a) => {
          const on = kids.apps.includes(a.pkg);
          return (
            <li key={a.pkg}>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                onClick={() => {
                  haptic("light");
                  onChange(on ? kids.apps.filter((p) => p !== a.pkg) : [...kids.apps, a.pkg]);
                }}
                className="flex w-full items-center gap-3.5 py-2.5 text-left"
              >
                <AppPicture pkg={a.pkg} label={a.label} />
                <span className="min-w-0 flex-1 truncate text-[15px]">{a.label}</span>
                {on && (
                  <span className="flex items-center gap-1.5 text-[13px] text-cyan">
                    <I.Lock size={15} />
                    PIN
                  </span>
                )}
                <Toggle on={on} />
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function AppPicture({ pkg, label }: { pkg: string; label: string }) {
  const src = useIcon(pkg);
  return (
    <span className="relative block h-9 w-16 shrink-0 overflow-hidden rounded-[10px] border border-white/8 bg-white/5">
      {src ? <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" /> : <span className="absolute inset-0 grid place-items-center font-display text-[16px] text-muted">{Array.from(label.trim())[0]?.toUpperCase() ?? "·"}</span>}
    </span>
  );
}

// ---- the planet ----

/** The same planet the TV shows: asleep behind its ring, or awake while there is time to watch. */
export function SleepingPlanet({ awake, size = 110 }: { awake: boolean; size?: number }) {
  return (
    <motion.svg viewBox="0 0 120 100" width={size} height={(size * 100) / 120} aria-hidden="true" className="shrink-0 overflow-visible" animate={{ y: [0, -2.5, 0] }} transition={{ duration: awake ? 3.2 : 5, repeat: Infinity, ease: "easeInOut" }}>
      <defs>
        <radialGradient id="kids-planet" cx="0.36" cy="0.32" r="0.85">
          <stop offset="0" stopColor="#e9f6ff" />
          <stop offset="0.38" stopColor="#adc6ff" />
          <stop offset="0.74" stopColor="#8e7be0" />
          <stop offset="1" stopColor="#3c3480" />
        </radialGradient>
      </defs>
      <g transform="rotate(-14 60 52)">
        <path d="M8 52 a52 15 0 0 1 104 0" fill="none" stroke="#74d1ff" strokeOpacity="0.7" strokeWidth="1.6" />
      </g>
      <circle cx="60" cy="52" r="30" fill="url(#kids-planet)" />
      <g fill="none" stroke="#2a2560" strokeWidth="2.2" strokeLinecap="round">
        {awake ? (
          <>
            <circle cx="50" cy="49" r="2.3" fill="#2a2560" stroke="none" />
            <circle cx="70" cy="49" r="2.3" fill="#2a2560" stroke="none" />
            <path d="M54 56.5a7 5 0 0 0 12 0" />
          </>
        ) : (
          <>
            <path d="M45.5 49a5 4 0 0 0 9 0" />
            <path d="M65.5 49a5 4 0 0 0 9 0" />
            <path d="M56.5 57a4 3 0 0 0 7 0" />
          </>
        )}
      </g>
      <circle cx="45" cy="57.5" r="3.2" fill="#ff8ab8" opacity="0.4" />
      <circle cx="75" cy="57.5" r="3.2" fill="#ff8ab8" opacity="0.4" />
      <g transform="rotate(-14 60 52)">
        <path d="M112 52 a52 15 0 0 1 -104 0" fill="none" stroke="#74d1ff" strokeOpacity="0.85" strokeWidth="1.6" />
        <circle cx="103" cy="60.5" r="3" fill="#f2f4f8" />
      </g>
      {!awake &&
        [0, 1].map((i) => (
          <motion.text key={i} x={92 + i * 9} y={24 - i * 8} fill="#dce3f7" fontSize={10 + i * 3} className="font-display" animate={{ opacity: [0, 0.8, 0], y: [3, -3, -7] }} transition={{ duration: 3.6, delay: i * 1.2, repeat: Infinity }}>
            z
          </motion.text>
        ))}
    </motion.svg>
  );
}

/** On the remote while a time runs or the TV is locked: what is left, one tap from more. */
export function KidsPill({ left, over, onPress }: { left: number | null; over: string | null; onPress: () => void }) {
  if (!over && left === null) return null;
  return (
    <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="mt-3 flex justify-center">
      <Press label={over ? t("The TV is asleep. Give more time") : t("Kids' time: {time} left", { time: lengthWords(left ?? 0) })} onPress={onPress} className={`h-10 rounded-full border px-4 text-[13.5px] ${over ? "border-lilac/45 bg-lilac/10 text-text" : "border-white/10 bg-white/4 text-muted"}`}>
        <span className="flex items-center gap-2">
          <I.Moon size={15} className="text-lilac" />
          {over ? t("The TV is asleep. Give more time") : t("Kids' time: {time} left", { time: lengthWords(left ?? 0) })}
        </span>
      </Press>
    </motion.div>
  );
}
