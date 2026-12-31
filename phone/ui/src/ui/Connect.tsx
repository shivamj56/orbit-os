import { AnimatePresence, motion, useAnimationControls } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { bridge, BridgeError, chooseTv, cloud, haptic, tv as tvOps, type SignInWay, type Status, type TvRef } from "../bridge";
import { setDemoMode, useDemo } from "../demo";
import { Globe } from "../globe/Globe";
import { openSetup } from "../setup/flow";
import { useShare } from "../share";
import { cloudOn, reaches, signInFailed } from "../signin";
import { lastSaid, setAccount, useWorld } from "../store";
import { plainDigits, typedAddress } from "../keyboard";
import { isOrbit, MAKE_NAMES, WAKES } from "../makes";
import { CompatEntry } from "./Compat";
import { Press, spring } from "./kit";
import { Chevron, Gear, Globe as GlobeIcon, Planet, Try, Tv, Wifi } from "./icons";
import { openSettings } from "./panel";
import { SignInPills } from "./SignIn";
import { t, rich, tm } from "../i18n";

const fade = {
  initial: { opacity: 0, y: 14, filter: "blur(6px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)" },
  exit: { opacity: 0, y: -10, filter: "blur(6px)" },
  transition: { duration: 0.42, ease: [0.25, 1, 0.5, 1] },
} as const;

/**
 * Before the remote: find the TV on the Wi-Fi and pair once with the six digits it shows; or, from anywhere (and
 * when the Wi-Fi will not reach it), sign in (with Apple or Google) and link the TV once with the eight digits it shows.
 */
export function Connect({ status }: { status: Status }) {
  const { account, phone } = useWorld();
  const demo = useDemo();
  const [linking, setLinking] = useState(false);
  const state = status.state;
  const asleep = state === "searching" || state === "offline";
  const pairing = state === "needsPairing" || state === "pairing";
  useEffect(() => {
    if (account.tvLinked) setLinking(false);
  }, [account.tvLinked]);
  // No TV with Orbit on this Wi-Fi: after a few seconds of looking (a saved TV usually answers sooner), offer to put
  // Orbit OS on one.
  const [lookedLong, setLookedLong] = useState(false);
  useEffect(() => {
    setLookedLong(false);
    if (state !== "searching") return;
    const t = window.setTimeout(() => setLookedLong(true), 2500);
    return () => window.clearTimeout(t);
  }, [state]);
  const offerSetup = !linking && !pairing && (state === "offline" || (state === "searching" && lookedLong));
  // A shared link waits at the top until a TV answers: the screen makes room, so Settings stays in reach.
  const waiting = useShare().step === "waiting";

  return (
    <div className="relative flex h-full flex-col overflow-y-auto px-6 pt-[max(28px,var(--inset-top))] pb-[max(22px,var(--inset-bottom))]">
      {waiting && <div className="h-[74px] shrink-0" aria-hidden="true" />}
      <header className="flex items-center justify-between">
        <span className="font-display text-[19px] font-light tracking-[0.02em]">
          <span className="ribbon-text font-normal">Orbit</span>
        </span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-[12px] text-faint">
            {linking ? <GlobeIcon size={14} /> : <Wifi size={14} />} {linking ? t("From anywhere") : t("Home Wi-Fi")}
          </span>
          <Press label={t("Settings")} onPress={openSettings} className="glass h-10 w-10 shrink-0 rounded-full text-muted">
            <Gear size={18} />
          </Press>
        </span>
      </header>

      <div className={`mx-auto mt-3 transition-[width] duration-500 ${linking || pairing ? "w-[min(52vw,220px)]" : "w-[min(70vw,300px)]"}`}>
        <Globe mode="focus" asleep={asleep && !linking} />
      </div>

      <div className="relative mt-1">
        <AnimatePresence mode="wait">
          {linking ? (
            <motion.div key="link" {...fade}>
              <LinkTv onBack={() => setLinking(false)} />
            </motion.div>
          ) : state === "searching" ? (
            <motion.div key="searching" {...fade} className="text-center">
              <h1 className="font-display text-[29px] leading-tight font-light tracking-[-0.015em]">{t("Looking for your TV")}</h1>
              <p className="mt-2 text-[14px] text-muted">{tm(status.error) || t("Keep the phone on the same Wi-Fi as the TV.")}</p>
              <Dots />
            </motion.div>
          ) : state === "found" ? (
            <motion.div key="found" {...fade}>
              <h1 className="text-center font-display text-[29px] leading-tight font-light tracking-[-0.015em]">{t("Found it")}</h1>
              <p className="mt-2 text-center text-[14px] text-muted">{t("Tap your TV to connect.")}</p>
              <ul className="mt-5 space-y-2.5">
                {(status.found ?? []).map((t) => (
                  <li key={`${t.kind ?? "orbit"}:${t.address}`}>
                    <TvRow tv={t} />
                  </li>
                ))}
              </ul>
              {(status.found ?? []).some((f) => !isOrbit(f)) && (
                <p className="mx-auto mt-3 max-w-[36ch] text-center text-[12.5px] leading-snug text-faint">
                  {t("Other TVs work as a remote. The full Orbit OS needs Google TV or Android TV.")}
                </p>
              )}
            </motion.div>
          ) : pairing ? (
            <motion.div key={`pair-${status.pairing?.how ?? "orbit"}`} {...fade}>
              {status.pairing?.how === "allow" ? (
                <AllowOnTv status={status} />
              ) : status.pairing?.how === "setting" ? (
                <SettingOnTv status={status} />
              ) : (
                <Pairing tv={status.tv} chars={status.pairing?.chars === "hex" ? "hex" : "digits"} />
              )}
            </motion.div>
          ) : (
            <motion.div key="offline" {...fade} className="text-center">
              <h1 className="font-display text-[29px] leading-tight font-light tracking-[-0.015em]">{t("Can't reach the TV")}</h1>
              <p className="mx-auto mt-2 max-w-[32ch] text-[14px] text-muted">
                {tm(status.error) || t("Is the TV on, and the phone on the home Wi-Fi?")}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                {status.tv?.kind && WAKES.has(status.tv.kind) && <WakeTv />}
                <Press
                  label={t("Try again")}
                  onPress={() => bridge.call("discover").catch(() => {})}
                  className="glass h-11 rounded-full px-6 text-[15px]"
                >
                  {t("Try again")}
                </Press>
              </div>
              {/* A linked TV is kept by the account: there is nothing to forget here. */}
              {status.via !== "cloud" && <ChooseAnother />}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {!linking && !pairing && (
        <div className="mt-auto pt-5">
          <CompatEntry />
          <AnimatePresence initial={false}>{offerSetup && <SetupOffer />}</AnimatePresence>
          {/* A build of the app without the cloud has no account to sign in to, and most TVs show no link code. */}
          {cloudOn(account, phone) && reaches(account, lastSaid(status.tv?.address)) && <Anywhere onLink={() => setLinking(true)} />}
          {bridge.native && !demo && <TryDemo />}
          <ManualAddress />
        </div>
      )}
    </div>
  );
}

/** Demo mode's way in: everything Orbit does, with the pretend TV inside the app (store reviewers have no Google TV). */
function TryDemo() {
  return (
    <Press
      label={t("Try Orbit without a TV")}
      onPress={() => setDemoMode(true)}
      feel="medium"
      className="mt-3 h-12 w-full rounded-full border border-cyan/25 bg-cyan/[0.06] text-[14.5px] text-[#cdebff]"
    >
      <span className="flex items-center gap-2.5">
        <Try size={19} className="text-cyan" /> {t("Try Orbit without a TV")}
      </span>
    </Press>
  );
}

/** Orbit Setup's way in, for a home with no Orbit TV yet. */
function SetupOffer() {
  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.42, ease: [0.25, 1, 0.5, 1] }}
      className="overflow-hidden"
    >
      <motion.button
        type="button"
        whileTap={{ scale: 0.98 }}
        transition={spring}
        onClick={() => {
          haptic("medium");
          openSetup("install");
        }}
        className="glass mb-3 flex w-full items-center gap-3.5 rounded-[24px] p-4 text-left"
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/6 text-cyan">
          <Planet size={22} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15.5px]">{t("Set up Orbit OS on a TV")}</span>
          <span className="mt-0.5 block text-[13px] leading-snug text-faint">{t("No Orbit TV here yet? This phone puts it on one, over the Wi-Fi.")}</span>
        </span>
        <Chevron dir="right" size={18} className="shrink-0 text-faint" />
      </motion.button>
    </motion.div>
  );
}

function Dots() {
  return (
    <div className="mt-5 flex justify-center gap-2" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="h-1.5 w-1.5 rounded-full bg-cyan"
          animate={{ opacity: [0.2, 1, 0.2], scale: [0.8, 1.15, 0.8] }}
          transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.18, ease: "easeInOut" }}
        />
      ))}
    </div>
  );
}

function TvRow({ tv }: { tv: TvRef }) {
  const orbit = isOrbit(tv);
  return (
    <Press
      label={t("Connect to {name}", { name: tv.name })}
      onPress={() => chooseTv(tv).catch(() => {})}
      className="glass w-full rounded-[22px] px-4 py-3.5"
    >
      <span className="flex w-full items-center gap-3.5 text-left">
        <span className={`grid h-11 w-11 place-items-center rounded-2xl bg-white/6 ${orbit ? "text-cyan" : "text-muted"}`}>
          {orbit ? <Planet size={22} /> : <Tv size={22} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] font-medium">{tv.name === "TV" ? t("Your TV") : tv.name}</span>
          <span className="tabular block truncate text-[12.5px] text-faint">
            {orbit ? tv.address : `${MAKE_NAMES[tv.kind!]} · ${t("as a remote")} · ${tv.address}`}
          </span>
        </span>
        <span className="text-[13px] text-cyan">{t("Connect")}</span>
      </span>
    </Press>
  );
}

/** Digit boxes over one hidden input, in groups (3 + 3 for pairing, 4 + 4 for linking). */
function CodeBoxes({ length, group, value, busy, onChange, chars = "digits" }: {
  length: number;
  group: number;
  value: string;
  busy: boolean;
  onChange: (v: string) => void;
  /** "hex": the 0-9 and A-F an Android TV shows (shown in capitals); "digits" otherwise. */
  chars?: "digits" | "hex";
}) {
  const hex = chars === "hex";
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = window.setTimeout(() => input.current?.focus(), 450);
    return () => window.clearTimeout(t);
  }, []);
  const wide = length > 6;
  return (
    // A code reads from left to right in every language, as the TV shows it.
    <label dir="ltr" className={`relative mx-auto flex w-fit ${wide ? "gap-1.5" : "gap-2"}`} onClick={() => input.current?.focus()}>
      {Array.from({ length }, (_, i) => {
        const digit = value[i];
        const active = i === Math.min(value.length, length - 1) && !busy;
        return (
          <motion.span
            key={i}
            className={`grid place-items-center rounded-2xl border font-light tabular transition-colors ${
              wide ? "h-[50px] w-[33px] text-[22px]" : "h-[58px] w-[46px] text-[26px]"
            } ${active ? "border-cyan/70 bg-cyan/8" : digit ? "border-white/16 bg-white/6" : "border-white/8 bg-white/3"} ${
              i === group ? "ml-2.5" : ""
            }`}
            animate={digit ? { scale: [0.86, 1] } : { scale: 1 }}
            transition={spring}
          >
            {digit ?? (active ? <motion.span className="h-6 w-[2px] rounded bg-cyan" animate={{ opacity: [1, 0] }} transition={{ duration: 0.9, repeat: Infinity }} /> : "")}
          </motion.span>
        );
      })}
      <input
        ref={input}
        value={value}
        inputMode={hex ? "text" : "numeric"}
        autoCapitalize={hex ? "characters" : undefined}
        autoCorrect="off"
        spellCheck={false}
        autoComplete="one-time-code"
        aria-label={hex ? t("{length}-character code", { length }) : t("{length}-digit code", { length })}
        maxLength={length}
        className="absolute inset-0 opacity-0"
        onChange={(e) => {
          const typed = plainDigits(e.target.value);
          const v = (hex ? typed.toUpperCase().replace(/[^0-9A-F]/g, "") : typed.replace(/\D/g, "")).slice(0, length);
          if (v.length > value.length) haptic("tick");
          onChange(v);
        }}
      />
    </label>
  );
}

function Pairing({ tv, chars = "digits" }: { tv: TvRef | null; chars?: "digits" | "hex" }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const asked = useRef(false);
  const shake = useAnimationControls();
  const ask = () => bridge.call("askCode").catch((e: BridgeError) => setError(tm(e.message)));

  useEffect(() => {
    // Nobody should have to find a menu on the TV: the code is asked for as soon as this shows.
    if (!asked.current) {
      asked.current = true;
      ask();
    }
  }, []);

  const submit = async (value: string) => {
    setBusy(true);
    setError(null);
    try {
      await bridge.call("pair", { code: value });
      haptic("success");
    } catch (e) {
      haptic("error");
      setError(tm((e as Error).message));
      setCode("");
      shake.start({ x: [0, -12, 11, -8, 6, -3, 0], transition: { duration: 0.46 } });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="text-center">
      <h1 className="font-display text-[28px] leading-tight font-light tracking-[-0.015em]">{t("Enter the code on your TV")}</h1>
      <p className="mt-2 text-[14px] text-muted">
        {chars === "hex"
          ? t("It is on the TV's screen now.")
          : tv && tv.name !== "TV"
            ? rich(t("It is at the top of {tv} now."), { tv: <span className="text-text">{tv.name}</span> })
            : t("It is at the top of the TV now.")}
      </p>
      <motion.div animate={shake} className="mt-6">
        <CodeBoxes length={6} group={3} value={code} busy={busy} chars={chars} onChange={(v) => {
          setCode(v);
          if (v.length === 6) submit(v);
        }} />
      </motion.div>
      <div className="mt-4 min-h-[22px] text-[13.5px] text-rose" role="alert">{error}</div>
      <Press label={t("Show a new code on the TV")} onPress={() => { setError(null); ask(); }} className="mx-auto mt-1 h-10 rounded-full px-4 text-[14px] text-cyan">
        {t("Show a new code on the TV")}
      </Press>
      <ChooseAnother />
    </div>
  );
}

/** A TV of another make shows its own prompt the first time (Samsung, LG, Fire TV): the person accepts it there. */
function AllowOnTv({ status }: { status: Status }) {
  const kind = status.tv?.kind;
  const waiting = status.state === "pairing";
  const [busy, setBusy] = useState(false);
  const again = async () => {
    setBusy(true);
    try {
      await tvOps.again();
    } catch {
      /* the status says what happened */
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="text-center">
      <h1 className="font-display text-[28px] leading-tight font-light tracking-[-0.015em]">{t("Look at your TV")}</h1>
      <p className="mx-auto mt-2 max-w-[34ch] text-[14px] text-muted">
        {kind === "lg"
          ? t("Choose Accept on the TV with its own remote.")
          : kind === "firetv"
            ? t("Tick “Always allow from this computer”, then choose Allow, with the TV's own remote.")
            : t("Choose Allow on the TV with its own remote.")}
      </p>
      {waiting && !busy ? (
        <Dots />
      ) : (
        <>
          <p className="mx-auto mt-4 min-h-[22px] max-w-[34ch] text-[13.5px] text-rose" role="alert">{tm(status.error)}</p>
          <Press label={t("Try again")} onPress={again} disabled={busy} className="glass mx-auto mt-2 h-11 rounded-full px-6 text-[15px]">
            {busy ? t("Connecting…") : t("Try again")}
          </Press>
        </>
      )}
      <ChooseAnother />
    </div>
  );
}

/** A setting on the TV stops phones (Roku's network access, Fire TV's debugging, Samsung's device manager). */
function SettingOnTv({ status }: { status: Status }) {
  const [busy, setBusy] = useState(false);
  const again = async () => {
    setBusy(true);
    try {
      await tvOps.again();
    } catch {
      /* the status says what happened */
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="text-center">
      <h1 className="font-display text-[28px] leading-tight font-light tracking-[-0.015em]">{t("One setting on the TV")}</h1>
      <p className="mx-auto mt-3 max-w-[34ch] text-[14.5px] leading-relaxed text-muted">{tm(status.error)}</p>
      <Press label={t("Try again")} onPress={again} disabled={busy} className="glass mx-auto mt-5 h-11 rounded-full px-6 text-[15px]">
        {busy ? t("Connecting…") : t("Try again")}
      </Press>
      <ChooseAnother />
    </div>
  );
}

/** Back to the list of TVs: the chosen one is forgotten. It may be a TV that Orbit OS has come off, which never answers again. */
function ChooseAnother() {
  return (
    <Press label={t("Choose another TV")} onPress={() => bridge.call("forget").catch(() => {})} feel={null} className="mx-auto mt-2 h-10 rounded-full px-4 text-[13.5px] text-faint">
      {t("Choose another TV")}
    </Press>
  );
}

/** Wake-on-LAN for a Samsung or LG that is off but still on the network. */
function WakeTv() {
  const [sent, setSent] = useState(false);
  return (
    <Press
      label={t("Turn the TV on")}
      onPress={() => {
        haptic("medium");
        tvOps.wake().then((r) => setSent(r.sent)).catch(() => {});
      }}
      className="h-11 rounded-full bg-text px-6 text-[15px] font-medium text-ink"
    >
      {sent ? t("Connecting…") : t("Turn the TV on")}
    </Press>
  );
}

/** The way that does not need the Wi-Fi: Apple or Google (as the phone offers), then the TV's link code, once. */
function Anywhere({ onLink }: { onLink: () => void }) {
  const { account, phone } = useWorld();
  const [busy, setBusy] = useState<SignInWay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const signIn = async (way: SignInWay) => {
    setBusy(way);
    setError(null);
    try {
      const next = await cloud.signIn(way);
      setAccount(next);
      haptic("success");
      if (!next.tvLinked) onLink();
    } catch (e) {
      // A sheet closed before an account was chosen says so too, in the line under the buttons.
      setError(tm((e as Error).message) || signInFailed(way));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="glass rounded-[24px] p-4">
      <div className="flex items-center gap-2.5">
        <GlobeIcon size={19} className="text-gold" />
        <p className="text-[15.5px]">{t("Use from anywhere")}</p>
      </div>
      {!account.signedIn ? (
        <>
          <p className="mt-1.5 text-[13px] leading-relaxed text-faint">
            {phone.signIn.includes("apple")
              ? t("Sign in with Apple or Google. Works away from home, and when the Wi-Fi will not reach the TV.")
              : t("Sign in with the Google account that is on the TV. Works away from home, and when the Wi-Fi will not reach the TV.")}
          </p>
          <SignInPills ways={phone.signIn} busy={busy} onPress={signIn} className="mt-3.5" />
        </>
      ) : !account.tvLinked ? (
        <>
          <p className="mt-1.5 text-[13px] leading-relaxed text-faint">
            {rich(account.provider === "apple" ? t("Signed in with Apple as {email}. Now link the TV once with the code it shows.") : t("Signed in as {email}. Now link the TV once with the code it shows."), {
              email: <span className="break-words text-muted">{account.email}</span>,
            })}
          </p>
          <Press label={t("Link your TV")} onPress={onLink} feel="medium" className="mt-3.5 h-12 w-full rounded-full bg-text text-[15px] font-medium text-ink">
            {t("Link your TV")}
          </Press>
        </>
      ) : (
        <p className="mt-1.5 text-[13px] leading-relaxed text-faint">
          {rich(t("{tv} is linked to {email}."), { tv: account.tvName || t("Your TV"), email: <span className="break-words text-muted">{account.email}</span> })}{" "}
          {account.tvOnline ? t("Connecting…") : t("It is asleep or off now: turn it on with its remote, and Orbit connects by itself.")}
        </p>
      )}
      {error && <p className="mt-2 text-[13px] text-rose" role="alert">{error}</p>}
    </div>
  );
}

/** The eight digits a TV that can be linked shows: here, and in Settings while the TV is connected. */
export function LinkTv({ onBack }: { onBack: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const shake = useAnimationControls();
  const submit = async (value: string) => {
    setBusy(true);
    setError(null);
    try {
      setAccount(await cloud.linkTv(value));
      haptic("success");
    } catch (e) {
      haptic("error");
      setError(tm((e as Error).message));
      setCode("");
      shake.start({ x: [0, -12, 11, -8, 6, -3, 0], transition: { duration: 0.46 } });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="text-center">
      <h1 className="font-display text-[28px] leading-tight font-light tracking-[-0.015em]">{t("Link your TV")}</h1>
      <p className="mx-auto mt-2 max-w-[34ch] text-[14px] text-muted">
        {t("Go to Home on the TV: its link code shows at the top for two minutes. Type the eight digits here.")}
      </p>
      <motion.div animate={shake} className="mt-6">
        <CodeBoxes length={8} group={4} value={code} busy={busy} onChange={(v) => {
          setCode(v);
          if (v.length === 8) submit(v);
        }} />
      </motion.div>
      <div className="mt-4 min-h-[22px] text-[13.5px]" role="alert">
        {busy ? <span className="text-muted">{t("Linking…")}</span> : <span className="text-rose">{error}</span>}
      </div>
      <Press label={t("Back")} onPress={onBack} feel={null} className="mx-auto mt-1 h-10 rounded-full px-4 text-[14px] text-faint">
        {t("Back")}
      </Press>
    </div>
  );
}

function ManualAddress() {
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState("");
  return (
    <div className="mt-3">
      <AnimatePresence initial={false} mode="wait">
        {open ? (
          <motion.form
            key="form"
            {...fade}
            className="glass flex items-center gap-2 rounded-full p-1.5 pl-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (address.trim()) bridge.call("manualAddress", { address: address.trim() }).catch(() => {});
            }}
          >
            <input
              autoFocus
              value={address}
              onChange={(e) => setAddress(typedAddress(e.target.value))}
              placeholder="192.168.1.20"
              inputMode="decimal"
              aria-label={t("The TV's address")}
              className="tabular min-w-0 flex-1 bg-transparent text-[16px] text-text placeholder:text-faint focus:outline-none"
            />
            <button type="submit" className="h-11 rounded-full bg-text px-5 text-[15px] font-medium text-ink">
              {t("Connect")}
            </button>
          </motion.form>
        ) : (
          <motion.div key="link" {...fade} className="text-center">
            <button type="button" className="h-10 px-3 text-[13px] text-faint" onClick={() => setOpen(true)}>
              {t("Type the TV's address instead")}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
