import { motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { bridge, cloud, haptic, setupTv, tv, tv as tvOps, type Account, type AppEntry, type SelfChange, type SetupRecord, type Shown, type SignInWay, type Status, type TvInput, type TvState } from "../bridge";
import { setDemoMode, useDemo } from "../demo";
import { LINKS, openLink } from "../links";
import { APP_VERSION, openSetup, updateFrom, type FlowMode } from "../setup/flow";
import type { HomeChoice } from "../setup/lines";
import { addQuick, type Quick } from "../quick";
import { cloudOn, driveIsChosen, reaches } from "../signin";
import { lastSaid, patchTv, setAccount, updateSettings, useWorld } from "../store";
import { ORBIT_HOMES } from "../setup/plan";
import { openCompatNext } from "../compat";
import { cricketOffered } from "../cricket";
import { LinkTv } from "./Connect";
import * as I from "./icons";
import { Press, Sheet, spring } from "./kit";
import { nextPanel } from "./panel";
import { SignInPills } from "./SignIn";
import { chooseLanguage, READY, rich, systemLanguage, t, tm, useLanguage, type Language } from "../i18n";
import { capsOf, isOrbit, MAKE_NAMES } from "../makes";

// ---- app pictures, kept for the whole run ----

// A picture the TV does not have is kept as "" (many TVs of other makes have none): the tile then shows the app's
// first letter instead of waiting forever.
const icons = new Map<string, string>();
const asking = new Map<string, Promise<string | null>>();

function iconOf(pkg: string): Promise<string | null> {
  if (icons.has(pkg)) return Promise.resolve(icons.get(pkg)!);
  if (!asking.has(pkg)) {
    asking.set(
      pkg,
      tv
        .icon(pkg)
        .then(({ src }) => {
          icons.set(pkg, src);
          return src;
        })
        .catch(() => ""),
    );
  }
  return asking.get(pkg)!;
}

export function useIcon(pkg: string | null): string | null {
  const [src, setSrc] = useState<string | null>(pkg ? icons.get(pkg) ?? null : null);
  useEffect(() => {
    if (!pkg) return setSrc(null);
    let live = true;
    iconOf(pkg).then((s) => live && setSrc(s));
    return () => {
      live = false;
    };
  }, [pkg]);
  return src;
}

// ---- apps ----

export function AppsSheet({
  open,
  onClose,
  onLaunched,
  onFail,
  onSay,
  caps,
}: {
  open: boolean;
  onClose: () => void;
  onLaunched: (label: string) => void;
  onFail: (e: unknown) => void;
  onSay: (text: string) => void;
  caps: ReadonlySet<string>;
}) {
  const [apps, setApps] = useState<AppEntry[] | null>(null);
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (!open) return;
    setQuery("");
    tv.apps().then(setApps).catch(onFail);
  }, [open, onFail]);
  const shown = useMemo(
    () => (apps ?? []).filter((a) => a.label.toLowerCase().includes(query.trim().toLowerCase())),
    [apps, query],
  );
  return (
    <Sheet open={open} onClose={onClose} title={t("Apps")} tall>
      <label className="glass mb-4 flex h-12 items-center gap-2.5 rounded-full px-4">
        <I.Search size={18} className="text-faint" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("Find an app")}
          aria-label={t("Find an app")}
          className="min-w-0 flex-1 bg-transparent text-[16px] placeholder:text-faint focus:outline-none"
        />
      </label>
      {!query && <Inputs open={open} caps={caps} onClose={onClose} onSay={onSay} onFail={onFail} />}
      {!apps && <p className="py-10 text-center text-[14px] text-faint">{t("Asking the TV…")}</p>}
      <motion.ul className="grid grid-cols-2 gap-3" initial="hidden" animate="shown" variants={{ shown: { transition: { staggerChildren: 0.025 } } }}>
        {shown.map((a) => (
          <motion.li key={a.pkg} variants={{ hidden: { opacity: 0, y: 12 }, shown: { opacity: 1, y: 0 } }} transition={spring}>
            <AppTile app={a} onPress={() => {
              tv.launch(a.pkg).then(() => onLaunched(a.label)).catch(onFail);
              onClose();
            }} />
          </motion.li>
        ))}
      </motion.ul>
      {apps && shown.length === 0 && <p className="py-10 text-center text-[14px] text-faint">{t("No app by that name.")}</p>}
    </Sheet>
  );
}

/**
 * What is plugged into the TV, above its apps: a set-top box or a console is "opened" like an app. A TV that tells the
 * phone no list has one button that shows its own.
 */
function Inputs({ open, caps, onClose, onSay, onFail }: {
  open: boolean;
  caps: ReadonlySet<string>;
  onClose: () => void;
  onSay: (text: string) => void;
  onFail: (e: unknown) => void;
}) {
  const lists = caps.has("inputs");
  const [inputs, setInputs] = useState<TvInput[]>([]);
  useEffect(() => {
    // An app list without inputs is still an app list: a TV that does not answer this shows none.
    if (open && lists) tv.inputs().then(setInputs).catch(() => setInputs([]));
  }, [open, lists]);
  const chip = "glass flex h-12 shrink-0 items-center gap-2.5 rounded-[18px] px-3.5 text-left text-text";
  if (!lists && !caps.has("source")) return null;
  if (lists && !inputs.length) return null;
  return (
    <div className="-mx-5 mb-4 flex gap-2.5 overflow-x-auto px-5 [scrollbar-width:none]" role="group" aria-label={t("Inputs")}>
      {lists ? (
        inputs.map((input) => (
          <button
            key={input.id}
            type="button"
            className={chip}
            aria-label={t("Show {input}", { input: input.label })}
            onClick={() => {
              haptic("medium");
              tv.input(input.id).then(() => onSay(input.label)).catch(onFail);
              onClose();
            }}
          >
            <span className="relative text-cyan">
              <I.Input size={20} />
              {input.connected && <span className="absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-mint" />}
            </span>
            <span>
              <span className="block max-w-[150px] truncate text-[14px] leading-tight">{input.label}</span>
              {input.port && <span className="block text-[11.5px] leading-tight text-faint">{input.port}</span>}
            </span>
          </button>
        ))
      ) : (
        <button
          type="button"
          className={chip}
          onClick={() => {
            haptic("medium");
            tv.key("source").then(() => onSay(t("Choose the input on the TV"))).catch(onFail);
            onClose();
          }}
        >
          <I.Input size={20} className="text-cyan" />
          <span className="text-[14px]">{t("Inputs on the TV")}</span>
        </button>
      )}
    </div>
  );
}

function AppTile({ app, onPress }: { app: AppEntry; onPress: () => void }) {
  const src = useIcon(app.pkg);
  return (
    <Press label={t("Open {label}", { label: app.label })} onPress={onPress} feel="medium" className="w-full">
      <span className="block w-full">
        <span className="relative block aspect-video w-full overflow-hidden rounded-[18px] border border-white/8 bg-white/5">
          {src ? (
            <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" />
          ) : src === "" ? (
            <span className="absolute inset-0 grid place-items-center bg-gradient-to-br from-white/8 to-white/2 font-display text-[30px] font-light text-muted">
              {Array.from(app.label.trim())[0]?.toUpperCase() ?? "·"}
            </span>
          ) : (
            <span className="absolute inset-0 animate-pulse bg-white/4" />
          )}
          <span className="pointer-events-none absolute inset-0 rounded-[18px] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]" />
        </span>
        <span className="mt-1.5 block truncate px-1 text-left text-[13px] text-muted">{app.label}</span>
      </span>
    </Press>
  );
}

// ---- typing ----

export function TypeSheet({
  open,
  onClose,
  onDone,
  onFail,
  links = true,
  messages = false,
  start = "",
}: {
  open: boolean;
  onClose: () => void;
  onDone: (text: string) => void;
  onFail: (e: unknown) => void;
  /** False for a TV that opens no links from the phone: a link is then typed like any text. */
  links?: boolean;
  /** The TV can show someone's words to whoever is watching: the sheet has a second side for that. */
  messages?: boolean;
  /** Words to begin with (another app shared them to Orbit). */
  start?: string;
}) {
  const [side, setSide] = useState<"type" | "message">("type");
  const [text, setText] = useState("");
  const [enter, setEnter] = useState(true);
  const box = useRef<HTMLTextAreaElement>(null);
  const link = links && (/^\s*https?:\/\/\S+\s*$/i.test(text) || /^\s*(www\.|youtu\.be\/|youtube\.com\/)\S+\s*$/i.test(text));
  useEffect(() => {
    if (open) window.setTimeout(() => box.current?.focus(), 380);
  }, [open]);
  useEffect(() => {
    if (!open || !start) return;
    // Shared words are to be typed, also when a message to the TV was the last thing here.
    setSide("type");
    setText(start);
  }, [open, start]);
  const send = async () => {
    const value = text.trim();
    if (!value) return;
    try {
      if (link) {
        await tv.open(/^https?:/i.test(value) ? value : `https://${value}`);
        onDone(t("Opening the link on the TV"));
      } else {
        await tv.type(value, enter);
        onDone(t("Sent to the TV"));
      }
      haptic("success");
      setText("");
      onClose();
    } catch (e) {
      onFail(e);
    }
  };
  const switcher = messages && (
    <div className="glass mb-4 grid grid-cols-2 rounded-full p-1" role="tablist" aria-label={t("What the words are for")}>
      {(
        [
          ["type", t("Keyboard"), <I.Keyboard key="k" size={18} />],
          ["message", t("Message"), <I.Message key="m" size={17} />],
        ] as const
      ).map(([id, label, icon]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={side === id}
          onClick={() => {
            haptic("light");
            setSide(id);
          }}
          className={`relative z-10 flex h-10 items-center justify-center gap-2 rounded-full text-[14px] transition-colors ${side === id ? "text-ink" : "text-muted"}`}
        >
          {side === id && <motion.span layoutId="type-pill" className="pointer-events-none absolute inset-0 -z-10 rounded-full bg-text" transition={spring} />}
          {icon}
          {label}
        </button>
      ))}
    </div>
  );
  if (messages && side === "message") {
    return (
      <Sheet open={open} onClose={onClose} title={t("Message on the TV")}>
        {switcher}
        <MessageForm open={open} onDone={onDone} onFail={onFail} onClose={onClose} />
      </Sheet>
    );
  }
  return (
    <Sheet open={open} onClose={onClose} title={link ? t("Open a link") : t("Type on the TV")}>
      {switcher}
      <p className="mb-3 text-[13.5px] text-muted">
        {link ? t("The TV opens it, in the app it belongs to or in a browser.") : t("Into the search box that is open on the TV.")}
      </p>
      <textarea
        ref={box}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        placeholder={t("Search, a name, or a link")}
        aria-label={t("Text for the TV")}
        className="glass w-full resize-none rounded-[20px] px-4 py-3.5 text-[17px] leading-snug placeholder:text-faint focus:outline-none"
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            send();
          }
        }}
      />
      <div className="mt-4 flex items-center justify-between gap-3">
        {!link ? (
          <button
            type="button"
            role="switch"
            aria-checked={enter}
            onClick={() => setEnter(!enter)}
            className="flex h-11 items-center gap-2.5 text-[14px] text-muted"
          >
            <Toggle on={enter} />
            {t("Search after sending")}
          </button>
        ) : (
          <span className="flex items-center gap-2 text-[13.5px] text-cyan">
            <I.Link size={17} /> {t("A link")}
          </span>
        )}
        <Press label={t("Send")} onPress={send} disabled={!text.trim()} feel={null} className="h-12 rounded-full bg-text px-6 text-ink">
          <span className="flex items-center gap-2 text-[15px] font-medium">
            <I.Send size={18} /> {t("Send")}
          </span>
        </Press>
      </div>
    </Sheet>
  );
}

const FROM_KEY = "orbit-message-from";
/** As much as the TV shows (Orbit Home's PhoneDesk). */
const MESSAGE_MAX = 240;

const shownWords = (shown: Shown | undefined) =>
  shown === "wake"
    ? t("The TV is asleep: it shows this when it wakes")
    : shown === "quiet"
      ? t("The TV is quiet: it is in its notifications")
      : t("On the TV now");

/** Words for whoever is watching: over whatever plays, from the next room or from another city. */
function MessageForm({ open, onDone, onFail, onClose }: { open: boolean; onDone: (text: string) => void; onFail: (e: unknown) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const [from, setFrom] = useState(() => {
    try {
      return localStorage.getItem(FROM_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (open) window.setTimeout(() => box.current?.focus(), 380);
  }, [open]);
  const send = async (words: string) => {
    if (!words.trim() || busy) return;
    setBusy(true);
    try {
      const { shown } = await tv.message(words.trim(), from.trim());
      try {
        localStorage.setItem(FROM_KEY, from.trim());
      } catch {
        /* asked again next time */
      }
      haptic("success");
      setText("");
      onDone(shownWords(shown));
      onClose();
    } catch (e) {
      onFail(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <p className="mb-3 text-[13.5px] text-muted">{t("Whoever is watching sees it at the top of the screen.")}</p>
      <textarea
        ref={box}
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, MESSAGE_MAX))}
        rows={2}
        placeholder={t("Your message")}
        aria-label={t("Your message")}
        className="glass w-full resize-none rounded-[20px] px-4 py-3.5 text-[17px] leading-snug placeholder:text-faint focus:outline-none"
      />
      <ul className="-mx-5 mt-3 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]" aria-label={t("Ready messages")}>
        {[t("Dinner is ready"), t("Call me back"), t("A little quieter, please"), t("On the way home"), t("Time for bed")].map((words) => (
          <li key={words} className="shrink-0">
            <button
              type="button"
              onClick={() => {
                haptic("light");
                setText(words);
              }}
              className="h-10 rounded-full border border-white/10 bg-white/4 px-4 text-[13.5px] text-muted"
            >
              {words}
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-center gap-3">
        <label className="glass flex h-12 min-w-0 flex-1 items-center gap-2 rounded-full px-4">
          <span className="shrink-0 text-[13px] text-faint">{t("Sender")}</span>
          <input
            value={from}
            onChange={(e) => setFrom(e.target.value.slice(0, 40))}
            placeholder={t("Your name")}
            aria-label={t("Sender")}
            autoComplete="given-name"
            className="min-w-0 flex-1 bg-transparent text-[15px] placeholder:text-faint focus:outline-none"
          />
        </label>
        <Press label={t("Send")} onPress={() => send(text)} disabled={!text.trim() || busy} feel={null} className="h-12 shrink-0 rounded-full bg-text px-6 text-ink">
          <span className="flex items-center gap-2 text-[15px] font-medium">
            <I.Send size={18} /> {t("Send")}
          </span>
        </Press>
      </div>
    </>
  );
}

// ---- what is playing ----

function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

export function PlayerSheet({ open, onClose, state, onFail, volume = true }: {
  open: boolean;
  onClose: () => void;
  state: TvState | null;
  onFail: (e: unknown) => void;
  /** False when the TV does not take a volume level (only its volume keys). */
  volume?: boolean;
}) {
  const [now, setNow] = useState(Date.now());
  const [seen, setSeen] = useState({ at: Date.now(), position: state?.position ?? 0 });
  useEffect(() => setSeen({ at: Date.now(), position: state?.position ?? 0 }), [state?.position]);
  useEffect(() => {
    if (!open || !state?.playing) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [open, state?.playing]);
  const art = useIcon(state?.pkg && !ORBIT_HOMES.has(state.pkg) ? state.pkg : null);
  const position = state ? Math.min(state.duration || Infinity, seen.position + (state.playing ? now - seen.at : 0)) : 0;
  const share = state?.duration ? position / state.duration : 0;
  const media = (a: "play_pause" | "next" | "previous" | "forward" | "rewind") => {
    tv.media(a).catch(onFail);
    if (a === "play_pause" && state) patchTv({ playing: !state.playing });
  };
  return (
    <Sheet open={open} onClose={onClose} title={t("Now playing")}>
      <div className="flex items-center gap-4">
        <span className="relative h-[68px] w-[120px] shrink-0 overflow-hidden rounded-[16px] bg-white/6">
          {art ? <img src={art} alt="" className="absolute inset-0 h-full w-full object-cover" /> : (
            <span className="absolute inset-0 grid place-items-center text-muted"><I.Tv size={26} /></span>
          )}
        </span>
        <div className="min-w-0">
          <p className="truncate font-display text-[21px] leading-tight">{state?.title || state?.app || t("Nothing playing")}</p>
          <p className="mt-1 truncate text-[13.5px] text-muted">{state?.artist || state?.player || state?.app || ""}</p>
        </div>
      </div>
      {!!state?.duration && (
        <div className="mt-6">
          <div className="h-[5px] overflow-hidden rounded-full bg-white/10">
            <motion.div className="ribbon-line h-full" animate={{ width: `${share * 100}%` }} transition={{ duration: 0.5, ease: "linear" }} />
          </div>
          <div className="tabular mt-2 flex justify-between text-[12px] text-faint">
            <span>{clock(position)}</span>
            <span>-{clock(state.duration - position)}</span>
          </div>
        </div>
      )}
      <div className="mt-5 flex items-center justify-between px-1">
        <Press label={t("Previous")} onPress={() => media("previous")} className="h-14 w-14 rounded-full text-muted"><I.Prev size={24} /></Press>
        <Press label={t("Back 10 seconds")} onPress={() => media("rewind")} className="h-14 w-14 rounded-full text-text"><I.Rewind size={28} /></Press>
        <Press label={state?.playing ? t("Pause") : t("Play")} onPress={() => media("play_pause")} feel="medium" className="h-[74px] w-[74px] rounded-full bg-text text-ink">
          {state?.playing ? <I.Pause size={30} /> : <I.Play size={30} />}
        </Press>
        <Press label={t("Forward 10 seconds")} onPress={() => media("forward")} className="h-14 w-14 rounded-full text-text"><I.Forward size={28} /></Press>
        <Press label={t("Next")} onPress={() => media("next")} className="h-14 w-14 rounded-full text-muted"><I.Next size={24} /></Press>
      </div>
      {state && volume && <VolumeSlider state={state} onFail={onFail} />}
    </Sheet>
  );
}

function VolumeSlider({ state, onFail }: { state: TvState; onFail: (e: unknown) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const last = useRef(0);
  const set = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    const level = Math.round(Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * state.max);
    if (level === state.volume) return;
    patchTv({ volume: level, muted: false });
    const now = performance.now();
    if (now - last.current > 60 || level === 0 || level === state.max) {
      last.current = now;
      haptic("tick");
      tv.volume(level).catch(onFail);
    }
  };
  const share = state.max ? state.volume / state.max : 0;
  return (
    <div className="mt-7 flex items-center gap-3">
      <Press label={state.muted ? t("Unmute") : t("Mute")} onPress={() => { tv.key("mute").catch(onFail); patchTv({ muted: !state.muted }); }}
        className={`h-11 w-11 shrink-0 rounded-full ${state.muted ? "text-rose" : "text-muted"}`}>
        <I.Speaker size={20} muted={state.muted} level={share < 0.5 ? 1 : 2} />
      </Press>
      <div
        ref={track}
        className="relative h-11 flex-1 touch-none"
        role="slider"
        aria-label={t("Volume")}
        aria-valuemin={0}
        aria-valuemax={state.max}
        aria-valuenow={state.volume}
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          set(e.clientX);
        }}
        onPointerMove={(e) => e.buttons && set(e.clientX)}
        onPointerUp={() => tv.volume(state.volume).catch(onFail)}
      >
        <div className="absolute inset-x-0 top-1/2 h-[6px] -translate-y-1/2 overflow-hidden rounded-full bg-white/10">
          <div className="ribbon-line h-full" style={{ width: `${share * 100}%` }} />
        </div>
        <motion.div
          className="absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full bg-text shadow-[0_4px_14px_rgba(0,0,0,0.5)]"
          animate={{ left: `${share * 100}%` }}
          transition={{ type: "spring", stiffness: 900, damping: 50 }}
        />
      </div>
      <span className="tabular w-8 text-right text-[14px] text-muted">{state.volume}</span>
    </div>
  );
}

// ---- settings ----

export function Toggle({ on }: { on: boolean }) {
  return (
    <span className={`relative inline-flex h-[26px] w-[44px] shrink-0 rounded-full transition-colors ${on ? "bg-mint" : "bg-white/14"}`}>
      <motion.span className="absolute top-[3px] h-5 w-5 rounded-full bg-white shadow" animate={{ left: on ? 21 : 3 }} transition={spring} />
    </span>
  );
}

export function Row({ title, note, children, onPress, icon }: { title: string; note?: string; children?: React.ReactNode; onPress?: () => void; icon?: React.ReactNode }) {
  const Body = (
    <span className="flex w-full items-center justify-between gap-4 py-3.5 text-left">
      {icon && <span className="grid h-9 w-9 shrink-0 place-items-center self-start rounded-[12px] bg-white/5 text-cyan">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block text-[15.5px]">{title}</span>
        {note && <span className="mt-0.5 block text-[12.5px] leading-snug text-faint">{note}</span>}
      </span>
      {children}
    </span>
  );
  return onPress ? (
    <button type="button" className="block w-full" onClick={onPress}>
      {Body}
    </button>
  ) : (
    <div>{Body}</div>
  );
}

/** Settings › Language: the phone's own language, or any of Orbit's, each named in its own words. */
function LanguagePicker({ onDone }: { onDone: () => void }) {
  const { language, choice } = useLanguage();
  const [query, setQuery] = useState("");
  // Each language's name in the language on screen too ("Portuguese (Brazil)" in English, "पुर्तगाली (ब्राज़ील)" in Hindi).
  const local = useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames([language.code], { type: "language" });
    } catch {
      names = null;
    }
    return (l: Language) => {
      const n = names?.of(l.code);
      return n && n.toLowerCase() !== l.code.toLowerCase() ? n : l.english;
    };
  }, [language.code]);
  const sorted = useMemo(() => {
    const order = new Intl.Collator(language.code);
    return [...READY].sort((a, b) => order.compare(local(a), local(b)));
  }, [language.code, local]);
  const q = query.trim().toLocaleLowerCase();
  const shown = q ? sorted.filter((l) => [l.name, l.english, local(l), l.code].some((s) => s.toLocaleLowerCase().includes(q))) : sorted;
  const phone = systemLanguage();
  const pick = (next: string) => {
    haptic("light");
    void chooseLanguage(next);
    onDone();
  };
  const option = (key: string, title: string, note: string, chosen: boolean, onPress: () => void, l?: Language) => (
    <button key={key} type="button" onClick={onPress} aria-pressed={chosen} className="flex w-full items-center gap-3 py-3 text-left">
      <span className="min-w-0 flex-1">
        <span className="block text-[15.5px]" lang={l?.code} dir={l ? (l.rtl ? "rtl" : "ltr") : undefined}>
          {title}
        </span>
        <span className="mt-0.5 block text-[12.5px] text-faint">{note}</span>
      </span>
      {chosen && <I.Check size={20} className="shrink-0 text-mint" />}
    </button>
  );
  return (
    <div>
      <button type="button" onClick={onDone} className="-ml-1 flex min-h-11 items-center gap-1 px-1 text-[14px] text-cyan">
        <I.Caret dir="left" size={16} /> {t("Settings")}
      </button>
      <label className="glass mt-1 flex h-11 items-center gap-2.5 rounded-full px-4">
        <I.Search size={17} className="shrink-0 text-faint" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("Find a language")}
          aria-label={t("Find a language")}
          className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint"
        />
      </label>
      <div className="mt-2 divide-y divide-white/6">
        {!q && option("system", t("The phone's language"), phone.name, choice === "system", () => pick("system"))}
        {shown.map((l) => option(l.code, l.name, local(l), choice === l.code, () => pick(l.code), l))}
        {!shown.length && <p className="py-4 text-[14px] text-faint">{t("Orbit does not speak that language yet.")}</p>}
      </div>
      <p className="mt-3 pb-2 text-[12.5px] leading-snug text-faint">{t("Translations are new. Something wrong in yours? Tell us on the Orbit OS site's issue page.")}</p>
    </div>
  );
}

export function SettingsSheet({ open, onClose, status }: { open: boolean; onClose: () => void; status: Status }) {
  const { settings, account, phone, tv: state } = useWorld();
  const demo = useDemo();
  const { language, choice } = useLanguage();
  const [picking, setPicking] = useState(false);
  const [linking, setLinking] = useState(false);
  const [selfSaid, setSelfSaid] = useState<string | null>(null);
  useEffect(() => {
    if (open) return;
    setPicking(false);
    setLinking(false);
    setSelfSaid(null);
  }, [open]);
  useEffect(() => {
    if (account.tvLinked) setLinking(false);
  }, [account.tvLinked]);
  const tv = status.tv;
  // Accounts, the link from anywhere and the Drive backups: none of them where this build of the app has no cloud.
  const withCloud = cloudOn(account, phone);
  // A screen of Orbit Setup's over everything: the sheet goes first (setup takes the phone's Back from it).
  const go = (mode: FlowMode, to?: HomeChoice) => () => {
    haptic("light");
    onClose();
    openSetup(mode, tv, to);
  };
  // What this TV's Orbit Home can do, while it answers.
  const caps = capsOf(tv, status.state === "connected" ? state : null);
  // What kind of TV it is stays so while it sleeps: then what it said last counts.
  const said = status.state === "connected" ? state : lastSaid(tv?.address);
  // Set up on the TV itself, without developer mode: what the TV does on its own word, instead of Orbit Setup's rows.
  const selfMade = isOrbit(tv) && !!said?.can?.includes("self");
  const update = updateFrom(state);
  const askSelf = (change: SelfChange) => {
    haptic("medium");
    setSelfSaid(null);
    tvOps
      .self(change)
      .then(({ ask }) => setSelfSaid(ask ? t("The TV asks now. Answer there, with its remote or this one.") : change.home ? t("Done") : null))
      .catch((e: Error) => {
        haptic("error");
        setSelfSaid(tm(e.message));
      });
  };
  const checkTv = () => {
    haptic("light");
    openCompatNext();
    onClose();
  };
  // A TV from before Android 13 stays a plain remote's TV to this phone after Orbit Setup: the phone's record of the setup says
  // what is on it (`home` once it went through).
  const [record, setRecord] = useState<SetupRecord | null>(null);
  const plain = tv?.kind === "androidtv" ? tv.address : null;
  useEffect(() => {
    setRecord(null);
    if (!open || !plain) return;
    let here = true;
    setupTv
      .loadRecord(plain)
      .then((kept) => here && setRecord(kept.record?.undone ? null : kept.record))
      .catch(() => {});
    return () => {
      here = false;
    };
  }, [open, plain]);
  const undoRow = (
    <Row
      icon={<I.Undo size={20} />}
      title={t("Undo Orbit OS on this TV")}
      note={
        said?.store
          ? t("What it switched off comes back on, and the TV's own home screen and settings come back. Orbit Home stays: it was on the TV before.")
          : t("Removes Orbit entirely: what it switched off comes back on, the TV's own home screen and settings come back, and Orbit's apps come off.")
      }
      onPress={go("undo")}
    >
      <Chevron />
    </Row>
  );
  /** What Orbit Setup can do on a TV that it has set up. */
  const setupRows = (
    <>
      {withCloud && (
        <Row
          icon={<I.CloudUp size={20} />}
          title={t("Back up this TV's own setup")}
          note={
            driveIsChosen(account, phone)
              ? t("How the TV was before Orbit OS, as a small file in a Google Drive you choose.")
              : t("How the TV was before Orbit OS, as a small file in your own Google Drive.")
          }
          onPress={go("backup")}
        >
          <Chevron />
        </Row>
      )}
      <Row icon={<I.Home size={20} />} title={t("Use the TV's own home screen")} note={t("Only Home changes. Orbit Home stays on the TV for when you want it back.")} onPress={go("switch", "stock")}>
        <Chevron />
      </Row>
      <Row icon={<I.Planet size={20} />} title={t("Use Orbit Home again")} note={t("Orbit Home becomes the home screen once more.")} onPress={go("switch", "orbit")}>
        <Chevron />
      </Row>
      {undoRow}
    </>
  );
  return (
    <Sheet open={open} onClose={onClose} title={picking ? t("Language") : linking ? t("From anywhere") : t("Settings")}>
      {picking ? (
        <LanguagePicker onDone={() => setPicking(false)} />
      ) : linking ? (
        <LinkTv onBack={() => setLinking(false)} />
      ) : (
        <>
          <div className="glass flex items-center gap-3.5 rounded-[22px] p-4">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/6 text-cyan">
              <I.Tv size={24} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[16px] font-medium">{tv?.name || (demo ? t("The pretend TV") : t("No TV yet"))}</p>
              <p className="tabular truncate text-[12.5px] text-faint">
                {!tv
                  ? t("Orbit is looking on this Wi-Fi")
                  : status.via === "cloud"
                    ? account.provider === "apple"
                      ? t("Through Orbit's cloud, from anywhere")
                      : t("Through Google, from anywhere")
                    : `${tv.address}  ·  ${status.state === "connected" ? t("home Wi-Fi") : t("not answering now")}`}
              </p>
            </div>
          </div>

          <div className="mt-3 divide-y divide-white/6">
            <Row title={t("Feel the steps")} note={t("The phone ticks with every move of the TV's focus.")} onPress={() => updateSettings({ haptics: !settings.haptics })}>
              <Toggle on={settings.haptics} />
            </Row>
            {/* iOS lets no app use the volume buttons: an iPhone has no such row. */}
            {phone.volumeKeys && (
              <Row title={t("Phone's volume buttons")} note={t("Turn the TV up and down while Orbit is open.")} onPress={() => updateSettings({ volumeKeys: !settings.volumeKeys })}>
                <Toggle on={settings.volumeKeys} />
              </Row>
            )}
            <div className="py-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[15.5px]">{t("Pointer speed")}</span>
                <span className="tabular text-[13px] text-faint">{settings.speed.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.8}
                step={0.1}
                value={settings.speed}
                onChange={(e) => updateSettings({ speed: Number(e.target.value) })}
                aria-label={t("Pointer speed")}
                className="mt-3 w-full accent-[#74d1ff]"
              />
            </div>
            <Row title={t("Language")} note={choice === "system" ? t("{language}, as on the phone", { language: language.name }) : language.name} onPress={() => setPicking(true)}>
              <I.Caret dir="right" size={16} strokeWidth={2} className="shrink-0 text-faint" />
            </Row>
          </div>

          <QuickRows />

          {tv && !isOrbit(tv) && (
            <section className="mt-4" aria-label={t("This TV")}>
              <p className="px-1 text-[12px] font-medium tracking-[0.08em] text-faint uppercase">{t("This TV")}</p>
              <div className="divide-y divide-white/6">
                <Row
                  icon={<I.Remote size={20} />}
                  title={`${MAKE_NAMES[tv.kind!]}${tv.model ? ` · ${tv.model}` : ""}`}
                  note={t("Orbit works with this TV as a remote. Only Google TV and Android TV let an app change the home screen or switch apps off.")}
                />
                {tv.kind === "androidtv" && !record?.home && (
                  <Row icon={<I.Planet size={20} />} title={t("Set up Orbit OS on this TV")} note={t("A calm home screen and the ad apps switched off, with one-tap undo.")} onPress={go("install")}>
                    <Chevron />
                  </Row>
                )}
                {record && (record.home ? setupRows : undoRow)}
                {tv.kind === "firetv" && phone.liveTv && <LiveTvRow />}
              </div>
            </section>
          )}

          {tv && isOrbit(tv) && (
            <section className="mt-4" aria-label={t("This TV")}>
              <p className="px-1 text-[12px] font-medium tracking-[0.08em] text-faint uppercase">{t("This TV")}</p>
              <div className="divide-y divide-white/6">
                {status.state === "connected" && update && (
                  <Row
                    icon={<I.Planet size={20} />}
                    title={t("Update Orbit on this TV")}
                    note={update === "store" ? t("The TV's app store has the new Orbit. Its page opens on the TV.") : t("Kids' time, your own photo on Home, messages and more are waiting.")}
                    onPress={update === "store" ? () => askSelf({ update: true }) : go("update")}
                  >
                    <Chevron />
                  </Row>
                )}
                {!selfMade && selfSaid && (
                  <p role="status" className="py-3 text-[13px] leading-snug text-muted">
                    {selfSaid}
                  </p>
                )}
                {caps.has("look") && (
                  <Row
                    icon={<I.Brush size={20} />}
                    title={t("Make Home yours")}
                    note={t("Its layout, your own photo behind it, and the name it greets.")}
                    onPress={() => {
                      haptic("light");
                      nextPanel("look");
                    }}
                  >
                    <Chevron />
                  </Row>
                )}
                {caps.has("kids") && (
                  <Row
                    icon={<I.Moon size={19} />}
                    title={t("Kids' time")}
                    note={t("Half an hour and then good night, a limit for every day, and apps that ask for a PIN.")}
                    onPress={() => {
                      haptic("light");
                      nextPanel("kids");
                    }}
                  >
                    <Chevron />
                  </Row>
                )}
                {caps.has("cricket") && cricketOffered(phone) && (
                  <Row
                    icon={<I.Bat size={20} />}
                    title={t("Cricket score")}
                    note={t("Every wicket of your team, at the top of the TV.")}
                    onPress={() => {
                      haptic("light");
                      nextPanel("cricket");
                    }}
                  >
                    <Chevron />
                  </Row>
                )}
                {caps.has("care") && (
                  <Row
                    icon={<I.Gauge size={20} />}
                    title={t("Look after the TV")}
                    note={t("Its memory and storage, closing what was left open, and which apps are on.")}
                    onPress={() => {
                      haptic("light");
                      nextPanel("care");
                    }}
                  >
                    <Chevron />
                  </Row>
                )}
                {selfMade ? <SelfRows home={said?.self ?? "orbit"} ask={askSelf} onSetup={go("install")} note={selfSaid} /> : setupRows}
              </div>
            </section>
          )}

          <section className="mt-4" aria-label="Orbit OS">
            <p className="px-1 text-[12px] font-medium tracking-[0.08em] text-faint uppercase">{tv ? t("More") : "Orbit OS"}</p>
            <div className="divide-y divide-white/6">
              {withCloud && (
                <Row icon={<I.CloudDown size={20} />} title={t("Backups in Google Drive")} note={t("Each TV's backups, and putting a TV back from one.")} onPress={go("backups")}>
                  <Chevron />
                </Row>
              )}
              <Row icon={<I.Tv size={20} />} title={t("Set up Orbit OS on a TV")} note={t("Put Orbit OS on a TV from this phone.")} onPress={go("install")}>
                <Chevron />
              </Row>
              <Row icon={<I.TvCheck size={20} />} title={t("Is your TV compatible?")} note={t("See what Orbit can do on each TV on this Wi-Fi.")} onPress={checkTv}>
                <Chevron />
              </Row>
              {bridge.native && (
                <Row
                  icon={<I.Try size={20} />}
                  title={demo ? t("Leave the demo") : t("Try Orbit without a TV")}
                  note={demo ? t("Back to your own TV.") : t("Everything Orbit does, with a pretend TV inside the app. Your own TV is left alone.")}
                  onPress={() => {
                    haptic("medium");
                    onClose();
                    setDemoMode(!demo);
                  }}
                >
                  <Chevron />
                </Row>
              )}
            </div>
          </section>

          {withCloud && <AccountCard reach={reaches(account, said)} onLink={() => setLinking(true)} onDone={onClose} onDelete={go("account")} />}

          <section className="mt-4" aria-label={t("About")}>
            <p className="px-1 text-[12px] font-medium tracking-[0.08em] text-faint uppercase">{t("About")}</p>
            <div className="divide-y divide-white/6">
              <Row title={t("Privacy policy")} note={t("What Orbit keeps, where, and how to delete it.")} onPress={() => openLink(LINKS.privacy)}>
                <I.External size={18} className="shrink-0 text-faint" />
              </Row>
              <Row title={t("Report a problem")} note={t("On the Orbit OS site's issue page.")} onPress={() => openLink(LINKS.issues)}>
                <I.External size={18} className="shrink-0 text-faint" />
              </Row>
              <div className="py-3.5 text-[12.5px] text-faint">
                {t("Orbit {version} · made by {name}", { version: APP_VERSION, name: "Shivam Anil Jha" })}
              </div>
            </div>
          </section>

          {tv && (
            <button
              type="button"
              className="mt-5 h-12 w-full rounded-full border border-rose/30 text-[15px] text-rose"
              onClick={() => {
                haptic("heavy");
                bridge.call("forget").catch(() => {});
                onClose();
              }}
            >
              {t("Forget this TV")}
            </button>
          )}
        </>
      )}
    </Sheet>
  );
}

export const Chevron = () => <I.Chevron dir="right" size={18} className="shrink-0 text-faint" />;

/** The remote outside Orbit: Android's button in the notification panel, and a widget on the home screen. */
function QuickRows() {
  const { phone } = useWorld();
  const [added, setAdded] = useState<Partial<Record<Quick, boolean>>>({});
  // An older Android has the button too, but only the person can put it there: the note then says how.
  const byHand = phone.platform === "android" && !phone.quick.includes("tile");
  if (!phone.quick.length && !byHand) return null;
  const add = (what: Quick) => () => {
    haptic("light");
    addQuick(what)
      .then((there) => {
        if (!there) return;
        haptic("success");
        setAdded((a) => ({ ...a, [what]: true }));
      })
      .catch(() => haptic("error"));
  };
  const side = (what: Quick) => (added[what] ? <I.Check size={20} className="shrink-0 text-mint" /> : <I.Plus size={20} className="shrink-0 text-faint" />);
  return (
    <section className="mt-4" aria-label={t("Without opening Orbit")}>
      <p className="px-1 text-[12px] font-medium tracking-[0.08em] text-faint uppercase">{t("Without opening Orbit")}</p>
      <div className="divide-y divide-white/6">
        <Row
          icon={<I.Panel size={20} />}
          title={t("Remote in the notification panel")}
          note={byHand ? t("Pull the panel down all the way, tap the pencil, and drag Orbit up.") : t("One tap opens the remote, whatever app you are in.")}
          onPress={byHand || added.tile ? undefined : add("tile")}
        >
          {!byHand && side("tile")}
        </Row>
        {phone.quick.includes("widget") && (
          <Row
            icon={<I.Widget size={20} />}
            title={t("Remote on the home screen")}
            note={t("A widget with volume, mute, play and sleep. It works on the home Wi-Fi.")}
            onPress={add("widget")}
          >
            {side("widget")}
          </Row>
        )}
      </div>
    </section>
  );
}

/** A TV that was set up on the TV itself (phone/SPEC.md, "Without developer mode"): its Home button, and taking Orbit off. */
function SelfRows({ home, ask, onSetup, note }: { home: "orbit" | "tv"; ask: (change: SelfChange) => void; onSetup: () => void; note: string | null }) {
  return (
    <>
      {home === "orbit" ? (
        <Row icon={<I.Home size={20} />} title={t("Use the TV's own home screen")} note={t("Only Home changes. Orbit Home stays on the TV for when you want it back.")} onPress={() => ask({ home: "tv" })}>
          <Chevron />
        </Row>
      ) : (
        <Row icon={<I.Planet size={20} />} title={t("Use Orbit Home again")} note={t("Orbit Home becomes the home screen once more.")} onPress={() => ask({ home: "orbit" })}>
          <Chevron />
        </Row>
      )}
      <Row icon={<I.Shield size={20} />} title={t("Switch off the TV's ad apps")} note={t("Needs developer mode on the TV. Setup shows how, and Undo puts it all back.")} onPress={onSetup}>
        <Chevron />
      </Row>
      <Row icon={<I.Undo size={20} />} title={t("Take Orbit off this TV")} note={t("The TV asks first. Nothing else on it was changed.")} onPress={() => ask({ leave: true })}>
        <Chevron />
      </Row>
      {note && (
        <p role="status" className="py-3 text-[13px] leading-snug text-cyan">
          {note}
        </p>
      )}
    </>
  );
}

/** A Fire TV: put Orbit Live TV on it as an app (Amazon keeps its own home screen). */
function LiveTvRow() {
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const [error, setError] = useState<string | null>(null);
  return (
    <Row
      icon={<I.Channels size={20} />}
      title={state === "done" ? t("Installed Orbit Live TV") : state === "busy" ? t("Installing Orbit Live TV") : t("Put Orbit Live TV on this TV")}
      note={error ?? t("Free Hindi channels as an app on the Fire TV. It opens from the TV's own list of apps.")}
      onPress={
        state === "busy" || state === "done"
          ? undefined
          : () => {
              haptic("medium");
              setState("busy");
              setError(null);
              bridge
                .call("installLive", {}, 180_000)
                .then(() => {
                  haptic("success");
                  setState("done");
                })
                .catch((e: Error) => {
                  haptic("error");
                  setError(tm(e.message));
                  setState("failed");
                });
            }
      }
    >
      {state === "busy" ? <span className="text-[13px] text-faint">…</span> : state === "done" ? <I.Check size={18} className="text-mint" /> : <Chevron />}
    </Row>
  );
}

/**
 * The account Orbit is signed in to (Apple's or Google's). With `reach` it is also how the phone gets to the TV away from
 * the Wi-Fi, and the card says so; for any other TV it is for the backups in Google Drive alone.
 */
function AccountCard({ reach, onLink, onDone, onDelete }: { reach: boolean; onLink: () => void; onDone: () => void; onDelete: () => void }) {
  const { account, phone } = useWorld();
  /** What the card is doing: a way's sheet is open ("apple", "google"), or "unlink", or "out". */
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (what: string, job: () => Promise<Account>) => {
    setBusy(what);
    setError(null);
    try {
      setAccount(await job());
      haptic("light");
    } catch (e) {
      setError(tm((e as Error).message));
    } finally {
      setBusy(null);
    }
  };
  const drive = driveIsChosen(account, phone)
    ? t("Orbit keeps backups in Google Drive, for the account it is signed in with.")
    : t("Orbit keeps backups in the Google Drive of the account it is signed in with.");
  return (
    <div className="glass mt-4 rounded-[22px] p-4">
      <div className="flex items-center gap-2.5">
        <I.Globe size={20} className="text-gold" />
        <p className="text-[15.5px]">{reach ? t("From anywhere") : t("Your account")}</p>
        {reach && (
          <span className={`ml-auto rounded-full px-2.5 py-1 text-[11px] ${account.tvLinked ? "bg-mint/15 text-mint" : "bg-white/8 text-muted"}`}>
            {account.tvLinked ? (account.tvOnline ? t("TV online") : t("TV asleep")) : account.signedIn ? t("TV not linked") : t("Off")}
          </span>
        )}
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-faint">
        {account.signedIn
          ? <>{rich(account.provider === "apple" ? t("Signed in with Apple as {email}.") : t("Signed in as {email}."), { email: <span className="break-words text-muted">{account.email}</span> })}{" "}
              {account.tvLinked
                ? t("{tv} answers this phone from anywhere.", { tv: account.tvName || t("The TV") })
                : reach
                  ? t("Link the TV once with the code it shows at the top of Home.")
                  : drive}</>
          : !reach
            ? drive
            : phone.signIn.includes("apple")
            ? t("Sign in with Apple or Google, and Orbit reaches the TV away from home too.")
            : t("Sign in with the Google account that is on the TV, and Orbit reaches it away from home too.")}
      </p>
      {!account.signedIn ? (
        <SignInPills ways={phone.signIn} busy={busy} onPress={(way: SignInWay) => run(way, () => cloud.signIn(way))} className="mt-3.5" />
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {reach && !account.tvLinked && (
            <Press label={t("Link your TV")} onPress={onLink} disabled={!!busy} className="glass h-10 rounded-full px-4 text-[14px]">
              {t("Link your TV")}
            </Press>
          )}
          {account.tvLinked && (
            <Press label={t("Unlink the TV")} onPress={() => run("unlink", cloud.unlinkTv)} disabled={!!busy} className="glass h-10 rounded-full px-4 text-[14px]">
              {busy === "unlink" ? t("Unlinking…") : t("Unlink TV")}
            </Press>
          )}
          <Press label={t("Sign out")} onPress={() => run("out", cloud.signOut).then(onDone)} disabled={!!busy} className="glass h-10 rounded-full px-4 text-[14px] text-muted">
            {t("Sign out")}
          </Press>
        </div>
      )}
      {error && <p className="mt-2 text-[13px] text-rose" role="alert">{error}</p>}
      {account.signedIn && (
        <button type="button" onClick={onDelete} disabled={!!busy} className="mt-3 -mb-1 min-h-11 text-[13.5px] font-medium text-rose/90 disabled:opacity-45">
          {t("Delete my Orbit account")}
        </button>
      )}
    </div>
  );
}

const TIMERS = [15, 30, 45, 60, 90, 120];

export function SleepSheet({ open, onClose, onSleep, onPictureOff, timer }: {
  open: boolean;
  onClose: () => void;
  onSleep: () => void;
  /** Only for a TV that keeps a timer: the minutes left (0: none runs), and setting one. */
  timer?: { left: number; set: (minutes: number) => void };
  /** Only for a TV that can switch off just its picture. */
  onPictureOff?: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={t("Sleep")}>
      {onPictureOff && (
        <button
          type="button"
          onClick={() => {
            haptic("medium");
            onPictureOff();
          }}
          className="glass mb-5 flex w-full items-center gap-3.5 rounded-[22px] p-4 text-left"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/6 text-lilac">
            <I.ScreenOff size={22} />
          </span>
          <span className="min-w-0">
            <span className="block text-[15.5px] font-medium">{t("Only the picture off")}</span>
            <span className="mt-0.5 block text-[12.5px] leading-snug text-faint">{t("The sound goes on: for songs and bhajans.")}</span>
          </span>
        </button>
      )}
      {timer && (
        <div className="mb-6">
          <div className="flex min-h-10 items-center justify-between gap-3">
            <p className="text-[14px] text-muted">{timer.left > 0 ? t("The TV goes off in {n} min", { n: timer.left }) : t("Off by itself, after")}</p>
            {timer.left > 0 && (
              <button
                type="button"
                onClick={() => {
                  haptic("light");
                  timer.set(0);
                }}
                className="h-10 shrink-0 rounded-full px-3 text-[14px] text-cyan"
              >
                {t("Keep it on")}
              </button>
            )}
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2.5">
            {TIMERS.map((minutes) => (
              <Press
                key={minutes}
                label={t("{n} min", { n: minutes })}
                onPress={() => {
                  timer.set(minutes);
                  onClose();
                }}
                className="glass tabular h-12 rounded-[18px] text-[15px]"
              >
                {t("{n} min", { n: minutes })}
              </Press>
            ))}
          </div>
        </div>
      )}
      <p className="text-[14px] text-muted">{t("The TV goes to standby. Its remote turns it back on.")}</p>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <Press label={t("Cancel")} onPress={onClose} feel={null} className="glass h-12 rounded-full text-[15px]">
          {t("Cancel")}
        </Press>
        <Press label={t("Sleep now")} onPress={onSleep} feel="heavy" className="h-12 rounded-full bg-rose text-[15px] font-medium text-ink">
          {t("Sleep now")}
        </Press>
      </div>
    </Sheet>
  );
}
