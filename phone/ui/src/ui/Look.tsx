// Settings › Make Home yours. The question it answers: how will my TV's Home look with this? So a little TV stands at the
// top and wears every choice at once, and the real TV changes with it: the layout, what is behind it (a photo, one of
// Orbit's skies, or nothing), how dark that is, and the name the greeting says.
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as Touch } from "react";
import { haptic, tv, type HomeLayout, type HomeLook, type Status } from "../bridge";
import { mark, t, tm } from "../i18n";
import { moved, photoJpeg, sendPicture, shownPart, skyJpeg, WHOLE, type Crop } from "../look/picture";
import { drawSky, SKIES, type Sky } from "../look/skies";
import * as I from "./icons";
import { Press, Sheet, spring } from "./kit";

const LAYOUTS: Record<HomeLayout, { name: string; about: string }> = {
  orbit: { name: "Orbit", about: mark("Your apps on a curve, and the light in the middle") },
  cinema: { name: mark("Cinema"), about: mark("The chosen app's own picture, large behind it") },
  dock: { name: mark("Dock"), about: mark("One row of apps, and room for your picture") },
  grid: { name: mark("Grid"), about: mark("Every app at once") },
};

const NAME_MAX = 40;

/** What the row of pictures says is behind Home: one sent now, the one the TV has, or none. */
type Chosen = "none" | "tv" | string;

export function LookSheet({ open, onClose, status }: { open: boolean; onClose: () => void; status: Status }) {
  const [look, setLook] = useState<HomeLook | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Chosen>("none");
  /** What the little TV shows behind the layout: a data URL, or null for the dark. */
  const [behind, setBehind] = useState<string | null>(null);
  const [sending, setSending] = useState<{ what: Chosen; part: number } | null>(null);
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const near = status.via !== "cloud";

  const load = useCallback(() => {
    setError(null);
    return tv
      .look({ thumb: true })
      .then((l) => {
        setLook(l);
        setChosen(l.wallpaper.on ? "tv" : "none");
        setBehind(l.wallpaper.on && l.wallpaper.thumb ? asPicture(l.wallpaper.thumb) : null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!open) return;
    setLook(null);
    setPhoto(null);
    setSending(null);
    load();
  }, [open, load]);

  /** Shown on the little TV at once; the real one answers how it is now. */
  const change = (what: Parameters<typeof tv.look>[0], here: (l: HomeLook) => HomeLook) => {
    if (!look) return;
    const before = look;
    setError(null);
    setLook(here(look));
    tv.look(what)
      .then((l) => setLook((now) => (now ? { ...l, wallpaper: { ...l.wallpaper, thumb: now.wallpaper.thumb } } : l)))
      .catch((e: Error) => {
        haptic("error");
        setLook(before);
        setError(e.message);
      });
  };

  const send = async (what: Chosen, make: () => Promise<Uint8Array>, thumb: string) => {
    if (sending) return;
    const was = { chosen, behind };
    setError(null);
    setChosen(what);
    setBehind(thumb);
    setSending({ what, part: 0 });
    try {
      await sendPicture(await make(), (part) => setSending({ what, part }));
      haptic("success");
      setPhoto(null);
      setLook((now) => now && { ...now, wallpaper: { ...now.wallpaper, there: true, on: true, thumb } });
    } catch (e) {
      haptic("error");
      setChosen(was.chosen);
      setBehind(was.behind);
      setError((e as Error).message);
    } finally {
      setSending(null);
    }
  };

  const pick = async () => {
    haptic("light");
    setError(null);
    try {
      const { src } = await tv.pickPhoto();
      if (!src) return;
      const picture = new Image();
      picture.src = src;
      await picture.decode();
      setPhoto(picture);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const layouts = look?.layouts ?? (["orbit", "cinema", "dock", "grid"] as HomeLayout[]);
  const layout = look?.layout ?? "orbit";
  const words = (
    <AnimatePresence initial={false}>
      {error && (
        <motion.p role="alert" className="pt-3 text-center text-[13.5px] leading-snug text-rose" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
          {tm(error) || t("The TV did not take that.")}
        </motion.p>
      )}
    </AnimatePresence>
  );

  if (photo) {
    return (
      <Sheet open={open} onClose={onClose} title={t("Your photo")}>
        <Cropper
          photo={photo}
          layout={layout}
          dim={look?.wallpaper.dim ?? 40}
          part={sending?.part ?? null}
          onBack={() => setPhoto(null)}
          onDone={(crop, thumb) => send("photo", () => photoJpeg(photo, crop), thumb)}
        />
        {words}
      </Sheet>
    );
  }

  return (
    <Sheet open={open} onClose={onClose} title={t("Make Home yours")} tall>
      <div className="mx-auto w-full max-w-[420px]">
        <LittleTv layout={layout} behind={behind} dim={look?.wallpaper.dim ?? 40} waiting={!look && !error} />
        <p className="mt-2.5 min-h-[18px] text-center text-[13px] text-muted">{look ? t(LAYOUTS[layout].about) : t("Asking the TV…")}</p>
        {words}
        {error && !look && (
          <button type="button" onClick={load} className="mx-auto mt-2 block h-11 rounded-full px-5 text-[14.5px] text-cyan">
            {t("Try again")}
          </button>
        )}

        <Heading>{t("Layout")}</Heading>
        <div className="grid gap-2.5" style={{ gridTemplateColumns: `repeat(${layouts.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label={t("Layout")}>
          {layouts.map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={!!look && l === layout}
              disabled={!look}
              onClick={() => {
                if (l === layout) return;
                haptic("medium");
                change({ layout: l }, (now) => ({ ...now, layout: l }));
              }}
              className="flex flex-col items-center gap-1.5 disabled:opacity-50"
            >
              <span className={`relative block w-full rounded-[13px] border p-[3px] transition-colors ${look && l === layout ? "border-cyan" : "border-white/12"}`}>
                <span className="block overflow-hidden rounded-[9px] bg-[#070a12]">
                  <LayoutArt kind={l} />
                </span>
              </span>
              <span className={`text-[12.5px] ${look && l === layout ? "text-text" : "text-muted"}`}>{t(LAYOUTS[l].name)}</span>
            </button>
          ))}
        </div>

        <Heading>{t("The picture behind Home")}</Heading>
        <div className="-mx-5 flex gap-2.5 overflow-x-auto px-5 pb-1 [scrollbar-width:none]" role="radiogroup" aria-label={t("The picture behind Home")}>
          <Picture
            label={t("No picture")}
            on={chosen === "none"}
            disabled={!look || !!sending}
            onPress={() => {
              setChosen("none");
              setBehind(null);
              if (look?.wallpaper.on) change({ wallpaper: false }, (now) => ({ ...now, wallpaper: { ...now.wallpaper, on: false } }));
            }}
          >
            <span className="grid h-full w-full place-items-center bg-[#04050a] text-faint">
              <I.Close size={16} />
            </span>
          </Picture>
          <button type="button" disabled={!look || !!sending || !near} onClick={pick} className="shrink-0 disabled:opacity-40">
            <span className="grid h-[60px] w-[106px] place-items-center rounded-[14px] border border-dashed border-cyan/45 bg-cyan/6 text-cyan">
              <I.Photo size={24} />
            </span>
            <span className="mt-1.5 block w-[106px] truncate text-center text-[12.5px] text-text">{t("Your photo")}</span>
          </button>
          {/* The picture the TV has, unless it is the sky chosen just now, which stands in its own place. */}
          {look?.wallpaper.there && look.wallpaper.thumb && !SKIES.some((sky) => sky.id === chosen) && (
            <Picture
              label={t("On the TV now")}
              on={chosen === "tv" || chosen === "photo"}
              part={sending?.what === "photo" ? sending.part : null}
              disabled={!!sending}
              onPress={() => {
                setChosen("tv");
                setBehind(asPicture(look.wallpaper.thumb!));
                if (!look.wallpaper.on) change({ wallpaper: true }, (now) => ({ ...now, wallpaper: { ...now.wallpaper, on: true } }));
              }}
            >
              <img src={asPicture(look.wallpaper.thumb)} alt="" className="h-full w-full object-cover" />
            </Picture>
          )}
          {SKIES.map((sky) => (
            <SkyChoice key={sky.id} sky={sky} on={chosen === sky.id} part={sending?.what === sky.id ? sending.part : null} disabled={!look || !!sending || !near} onPress={(thumb) => send(sky.id, () => skyJpeg(sky), thumb)} />
          ))}
        </div>
        <p className="mt-2.5 px-1 text-[12.5px] leading-snug text-faint">
          {near ? t("A photo goes from this phone straight to the TV, over your own Wi-Fi. Nobody else gets it.") : t("Pictures go over the home Wi-Fi: choose one when you are there.")}
        </p>

        {look?.wallpaper.on && <Darkness dim={look.wallpaper.dim} onMove={(dim) => setLook((now) => now && { ...now, wallpaper: { ...now.wallpaper, dim } })} onChange={(dim) => change({ dim }, (now) => ({ ...now, wallpaper: { ...now.wallpaper, dim } }))} />}

        <Heading>{t("Who Home greets")}</Heading>
        <GreetingName name={look?.name ?? ""} disabled={!look} onChange={(name) => change({ name }, (now) => ({ ...now, name }))} />
      </div>
    </Sheet>
  );
}

const asPicture = (thumb: string) => (thumb.startsWith("data:") ? thumb : `data:image/jpeg;base64,${thumb}`);

const Heading = ({ children }: { children: React.ReactNode }) => <h3 className="mt-6 mb-2.5 px-1 text-[15.5px] font-normal">{children}</h3>;

/** One thing to put behind Home, with how far it is on its way to the TV. */
function Picture({ label, on, part = null, disabled, onPress, children }: { label: string; on: boolean; part?: number | null; disabled?: boolean; onPress: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        haptic("light");
        onPress();
      }}
      className={`shrink-0 ${disabled && part === null ? "opacity-45" : ""}`}
    >
      <span className={`relative block h-[60px] w-[106px] rounded-[14px] border p-[3px] transition-colors ${on ? "border-cyan" : "border-white/10"}`}>
        <span className="relative block h-full w-full overflow-hidden rounded-[10px]">
          {children}
          {part !== null && (
            <span className="absolute inset-x-0 bottom-0 h-1 bg-black/50">
              <motion.span className="block h-full bg-cyan" initial={{ width: "4%" }} animate={{ width: `${Math.max(4, part * 100)}%` }} transition={{ duration: 0.2 }} />
            </span>
          )}
        </span>
      </span>
      <span className={`mt-1.5 block w-[106px] truncate text-center text-[12.5px] ${on ? "text-text" : "text-muted"}`}>{label}</span>
    </button>
  );
}

function SkyChoice({ sky, on, part, disabled, onPress }: { sky: Sky; on: boolean; part: number | null; disabled: boolean; onPress: (thumb: string) => void }) {
  const thumb = useMemo(() => {
    const made = document.createElement("canvas");
    made.width = 320;
    made.height = 180;
    drawSky(made.getContext("2d")!, 320, 180, sky);
    return made.toDataURL("image/jpeg", 0.85);
  }, [sky]);
  return (
    <Picture label={t(sky.name)} on={on} part={part} disabled={disabled} onPress={() => onPress(thumb)}>
      <img src={thumb} alt="" className="h-full w-full object-cover" />
    </Picture>
  );
}

/** How dark the picture is made behind the words; the TV hears it once the finger rests. */
function Darkness({ dim, onMove, onChange }: { dim: number; onMove: (dim: number) => void; onChange: (dim: number) => void }) {
  const rest = useRef(0);
  useEffect(() => () => window.clearTimeout(rest.current), []);
  return (
    <label className="mt-4 flex items-center gap-3 px-1">
      <I.Sun size={18} className="shrink-0 text-muted" />
      <input
        type="range"
        min={0}
        max={80}
        step={5}
        value={dim}
        aria-label={t("How dark the picture is")}
        onChange={(e) => {
          const next = Number(e.target.value);
          onMove(next);
          window.clearTimeout(rest.current);
          rest.current = window.setTimeout(() => onChange(next), 450);
        }}
        className="w-full accent-[#74d1ff]"
      />
      <I.Moon size={17} className="shrink-0 text-muted" />
    </label>
  );
}

function GreetingName({ name, disabled, onChange }: { name: string; disabled: boolean; onChange: (name: string) => void }) {
  const [text, setText] = useState(name);
  useEffect(() => setText(name), [name]);
  const done = () => {
    const next = text.trim();
    if (next !== name) {
      haptic("light");
      onChange(next);
    }
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
      }}
      className="glass flex h-[52px] items-center gap-2 rounded-full px-5"
    >
      <span className="shrink-0 text-[14px] text-faint">{t("Good evening,")}</span>
      <input
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value.slice(0, NAME_MAX))}
        onBlur={done}
        placeholder={t("A name, or nothing")}
        aria-label={t("Who Home greets")}
        enterKeyHint="done"
        autoComplete="off"
        className="min-w-0 flex-1 bg-transparent text-[16px] placeholder:text-faint focus:outline-none"
      />
      {text.trim() !== name && <I.Check size={18} className="shrink-0 text-cyan" />}
    </form>
  );
}

// ---- the little TV ----

function LittleTv({ layout, behind, dim, waiting }: { layout: HomeLayout; behind: string | null; dim: number; waiting: boolean }) {
  return (
    <div className="px-6">
      <div className="relative aspect-video overflow-hidden rounded-[14px] border-[3px] border-[#1b2030] bg-black shadow-[0_18px_46px_rgba(0,0,0,0.55)]" role="img" aria-label={t("Your TV with {layout}", { layout: t(LAYOUTS[layout].name) })}>
        <AnimatePresence initial={false}>
          {behind && (
            <motion.img key={behind.slice(-40)} src={behind} alt="" className="absolute inset-0 h-full w-full object-cover" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }} />
          )}
        </AnimatePresence>
        {behind && <div className="absolute inset-0 bg-black transition-opacity duration-150" style={{ opacity: dim / 100 }} />}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={layout} className="absolute inset-0" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: waiting ? 0.35 : 1, scale: 1 }} exit={{ opacity: 0, scale: 1.03 }} transition={{ duration: 0.22 }}>
            <LayoutArt kind={layout} />
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="mx-auto h-[5px] w-[30%] rounded-b-full bg-[#1b2030]" />
    </div>
  );
}

const TILES = ["#ff5a4e", "#1ed7a0", "#8b3dff", "#1aa3ff", "#f2c14e", "#ff8ad8", "#ff8800", "#3e5bff", "#34a853", "#74d1ff", "#b86bff", "#9aa3b5"];

/** Home in a few strokes, 160 by 90: enough to tell the four apart at the size of a thumb. */
function LayoutArt({ kind }: { kind: HomeLayout }) {
  const clock = (
    <>
      <rect x="12" y="12" width="22" height="7" rx="2" fill="#f2f4f8" opacity="0.9" />
      <rect x="38" y="14.5" width="30" height="3" rx="1.5" fill="#f2f4f8" opacity="0.4" />
      <circle cx="146" cy="15.5" r="3.4" fill="#f2f4f8" opacity="0.35" />
    </>
  );
  const dock = (y: number) => (
    <>
      <rect x="9" y={y} width="142" height="19" rx="6" fill="#0c0f18" fillOpacity="0.72" stroke="#fff" strokeOpacity="0.14" strokeWidth="0.6" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <rect key={i} x={13.5 + i * 22.6} y={y + 4} width="19" height="11" rx="2.6" fill={TILES[i]} opacity={i === 1 ? 1 : 0.62} stroke={i === 1 ? "#fff" : "none"} strokeWidth="1" />
      ))}
    </>
  );
  return (
    <svg viewBox="0 0 160 90" className="block h-full w-full" aria-hidden="true">
      {kind === "orbit" && (
        <>
          <rect x="54" y="10" width="52" height="6" rx="3" fill="#f2f4f8" opacity="0.88" />
          <rect x="66" y="20" width="28" height="2.6" rx="1.3" fill="#f2f4f8" opacity="0.4" />
          {/* The cards on the inside of a curve: the further out, the taller and the more turned. */}
          <path d="M0 33 L7 35 V63 L0 65z" fill="#5f6779" opacity="0.5" />
          <path d="M14 34 L42 38 V60 L14 64z" fill="#6b7488" opacity="0.6" />
          <path d="M47 38.5 L66 40 V58 L47 59.5z" fill="#8892a6" opacity="0.62" />
          <rect x="70" y="40" width="10" height="18" fill="#8b93a5" opacity="0.8" />
          <rect x="80" y="40" width="10" height="18" fill="#8b3dff" />
          <path d="M94 40 L113 38.5 V59.5 L94 58z" fill="#1aa3ff" />
          <path d="M118 38 L146 34 V64 L118 60z" fill="#ff5a4e" />
          <path d="M153 35 L160 33 V65 L153 63z" fill="#1ed7a0" />
          <rect x="79.2" y="34" width="1.6" height="30" rx="0.8" fill="#dff5ff" />
          <rect x="76" y="35" width="8" height="28" rx="4" fill="#74d1ff" opacity="0.28" />
          <rect x="70" y="69" width="20" height="3" rx="1.5" fill="#f2f4f8" opacity="0.75" />
          <rect x="42" y="78" width="76" height="8" rx="4" fill="none" stroke="#fff" strokeOpacity="0.28" strokeWidth="0.8" />
        </>
      )}
      {kind === "cinema" && (
        <>
          <defs>
            <linearGradient id="look-art" x1="0" x2="1">
              <stop offset="0.1" stopColor="#1ed7a0" stopOpacity="0" />
              <stop offset="1" stopColor="#1ed7a0" stopOpacity="0.75" />
            </linearGradient>
            <linearGradient id="look-foot" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0.35" stopColor="#05060a" stopOpacity="0" />
              <stop offset="0.8" stopColor="#05060a" stopOpacity="0.9" />
            </linearGradient>
          </defs>
          <rect width="160" height="90" fill="url(#look-art)" />
          <rect width="160" height="90" fill="url(#look-foot)" />
          {clock}
          <rect x="12" y="34" width="46" height="9" rx="3" fill="#f2f4f8" opacity="0.92" />
          <rect x="12" y="47" width="10" height="2.4" rx="1.2" fill="#f2f4f8" />
          <rect x="24" y="47" width="2.4" height="2.4" rx="1.2" fill="#f2f4f8" opacity="0.4" />
          <rect x="28.4" y="47" width="2.4" height="2.4" rx="1.2" fill="#f2f4f8" opacity="0.4" />
          {dock(62)}
        </>
      )}
      {kind === "dock" && (
        <>
          {clock}
          <rect x="12" y="50" width="30" height="7" rx="2.4" fill="#f2f4f8" opacity="0.85" />
          {dock(63)}
        </>
      )}
      {kind === "grid" && (
        <>
          {clock}
          {TILES.map((colour, i) => (
            <rect key={i} x={12 + (i % 6) * 23.1} y={29 + Math.floor(i / 6) * 18.5} width="20" height="12" rx="2.8" fill={colour} opacity={i === 2 ? 1 : 0.68} stroke={i === 2 ? "#fff" : "none"} strokeWidth="1" />
          ))}
          {[0, 1, 2, 3].map((i) => (
            <rect key={`l${i}`} x={12 + i * 23.1} y="66" width="20" height="12" rx="2.8" fill={TILES[(i * 5 + 3) % 12]} opacity="0.5" />
          ))}
        </>
      )}
    </svg>
  );
}

// ---- which part of a photo ----

function Cropper({ photo, layout, dim, part, onBack, onDone }: {
  photo: HTMLImageElement;
  layout: HomeLayout;
  dim: number;
  /** How far the photo is on its way to the TV; null while the person is still choosing. */
  part: number | null;
  onBack: () => void;
  onDone: (crop: Crop, thumb: string) => void;
}) {
  const [crop, setCrop] = useState(WHOLE);
  const frame = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const { naturalWidth: w, naturalHeight: h } = photo;
  const shown = shownPart(w, h, crop);
  const busy = part !== null;

  const move = (e: Touch) => {
    const last = fingers.current.get(e.pointerId);
    const box = frame.current?.getBoundingClientRect();
    if (!last || !box || busy) return;
    const others = [...fingers.current].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (others.length) {
      const was = Math.hypot(last.x - others[0].x, last.y - others[0].y);
      const is = Math.hypot(e.clientX - others[0].x, e.clientY - others[0].y);
      if (was > 8) setCrop((c) => moved(w, h, { ...c, near: Math.min(4, Math.max(1, (c.near * is) / was)) }, 0, 0));
      return;
    }
    setCrop((c) => moved(w, h, c, (e.clientX - last.x) / box.width, (e.clientY - last.y) / box.height));
  };
  const lift = (e: Touch) => fingers.current.delete(e.pointerId);

  const done = () => {
    const small = document.createElement("canvas");
    small.width = 320;
    small.height = 180;
    small.getContext("2d")!.drawImage(photo, shown.x, shown.y, shown.w, shown.h, 0, 0, 320, 180);
    onDone(crop, small.toDataURL("image/jpeg", 0.8));
  };

  return (
    <div className="mx-auto w-full max-w-[420px]">
      <div
        ref={frame}
        tabIndex={0}
        role="application"
        aria-label={t("Move the photo to choose the part the TV shows")}
        className="relative aspect-video cursor-grab touch-none overflow-hidden rounded-[16px] border-[3px] border-[#1b2030] bg-black outline-none focus-visible:border-cyan active:cursor-grabbing"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }}
        onPointerMove={move}
        onPointerUp={lift}
        onPointerCancel={lift}
        onKeyDown={(e) => {
          const step: Record<string, [number, number]> = { ArrowLeft: [0.05, 0], ArrowRight: [-0.05, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] };
          const by = step[e.key];
          if (!by) return;
          e.preventDefault();
          setCrop((c) => moved(w, h, c, by[0], by[1]));
        }}
      >
        <img
          src={photo.src}
          alt=""
          draggable={false}
          className="pointer-events-none absolute max-w-none"
          style={{ width: `${(w / shown.w) * 100}%`, height: `${(h / shown.h) * 100}%`, left: `${(-shown.x / shown.w) * 100}%`, top: `${(-shown.y / shown.h) * 100}%` }}
        />
        <div className="pointer-events-none absolute inset-0 bg-black" style={{ opacity: dim / 100 }} />
        <div className="pointer-events-none absolute inset-0 opacity-70">
          <LayoutArt kind={layout} />
        </div>
      </div>
      <p className="mt-3 text-center text-[13.5px] text-muted">{t("Move it with a finger, and pinch to go closer.")}</p>
      <label className="mt-4 flex items-center gap-3 px-1">
        <I.Minus size={18} className="shrink-0 text-muted" />
        <input
          type="range"
          min={1}
          max={4}
          step={0.05}
          value={crop.near}
          disabled={busy}
          aria-label={t("How close")}
          onChange={(e) => setCrop((c) => moved(w, h, { ...c, near: Number(e.target.value) }, 0, 0))}
          className="w-full accent-[#74d1ff]"
        />
        <I.Plus size={18} className="shrink-0 text-muted" />
      </label>
      <div className="mt-6 grid grid-cols-2 gap-2.5">
        <Press label={t("Back")} onPress={onBack} disabled={busy} className="glass h-12 rounded-full text-[15px]">
          {t("Back")}
        </Press>
        <Press label={t("Put it on the TV")} onPress={done} disabled={busy} feel="medium" className="relative h-12 overflow-hidden rounded-full bg-text text-[15px] font-medium text-ink">
          {busy && <motion.span className="absolute inset-y-0 left-0 bg-cyan" animate={{ width: `${part * 100}%` }} transition={spring} />}
          <span className="relative">{busy ? t("Sending…") : t("Put it on the TV")}</span>
        </Press>
      </div>
    </div>
  );
}
