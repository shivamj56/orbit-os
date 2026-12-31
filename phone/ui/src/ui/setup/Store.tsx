// The other way to put Orbit OS on a Google TV or Android TV: from the TV's own app store, without developer mode (phone/SPEC.md,
// "Without developer mode"). The TV shows its own guide once Orbit is open there; this screen says how to get so far, waits for
// Orbit to answer, and hands over to pairing.
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { haptic, tv as tvOps } from "../../bridge";
import { back, closeSetup, connectLabel, connectThroughGoogle, pairNow, tvName, useSetup } from "../../setup/flow";
import { useWorld } from "../../store";
import { TvPicture } from "./Setup";
import { DoneMark, Lead, NumberedStep, Quiet, Rise, Screen, Spinner, StepBar, TextButton, Title } from "./parts";
import { FULL_REMOTE, reachedAsRemote } from "./shared";
import { rich, t, tm } from "../../i18n";

/** Orbit's page in Google Play; a Google TV opens it in its own app store. */
export const TV_APP = "https://play.google.com/store/apps/details?id=dev.shiv.orbit.home";

const strong = (words: React.ReactNode) => <b className="font-semibold text-snow">{words}</b>;

export function StoreScreen() {
  const f = useSetup();
  const { status } = useWorld();
  const [said, setSaid] = useState<string | null>(null);
  const name = tvName(f);
  // The phone is this TV's remote already, through Google's own remote: it can open the page there.
  const driving = reachedAsRemote(f, status);
  const openThere = () => {
    haptic("medium");
    setSaid(null);
    tvOps
      .open(TV_APP)
      .then(() => setSaid(t("It is open on the TV")))
      .catch((e: Error) => setSaid(tm(e.message)));
  };
  return (
    <Screen label={t("Set it up on the TV itself")}>
      <StepBar step={2} total={3} onBack={back} />
      <Rise className="mt-[22px] flex flex-col gap-2">
        <Title>{t("Set it up on the TV itself")}</Title>
        <Lead>{t("The TV's app store brings Orbit, and the TV shows you one switch. No developer mode.")}</Lead>
      </Rise>
      <Rise className="mt-5">
        <StoreArt name={name === "your TV" ? undefined : name} />
      </Rise>
      <Rise className="mt-[18px] flex flex-col gap-3.5">
        <NumberedStep n={1}>{rich(t("On the TV, open the <b>app store</b> and search for <b>Orbit OS</b>"), { b: strong })}</NumberedStep>
        <NumberedStep n={2}>{rich(t("<b>Install</b> it, then open it"), { b: strong })}</NumberedStep>
        <NumberedStep n={3}>{rich(t("Do what the TV says: agree, and switch the <b>helper</b> on"), { b: strong })}</NumberedStep>
      </Rise>
      {driving && (
        <Rise className="mt-4">
          <Quiet onPress={openThere}>{t("Open the store page on the TV")}</Quiet>
          {said && (
            <p role="status" className="mt-2 text-center text-[13px] leading-snug text-mist">
              {said}
            </p>
          )}
        </Rise>
      )}
      <Rise className="mt-auto flex flex-col gap-2.5 pt-5">
        <div className="setup-card flex min-h-[64px] items-center gap-3 rounded-[18px] px-4 py-2.5" aria-live="polite">
          {f.store.up ? <DoneMark size={22} /> : <Spinner size={20} />}
          <span className="flex-1 text-[14px] text-haze">{f.store.up ? t("Orbit answers on the TV") : t("Waiting for Orbit on the TV")}</span>
          {f.store.up && (
            <button type="button" onClick={pairNow} className="h-11 shrink-0 px-1 text-[15px] font-semibold text-ice">
              {t("Continue")}
            </button>
          )}
        </div>
        <p className="px-1 text-[13px] leading-snug text-dusk">{t("This way the TV's ad apps stay on. Switching them off needs developer mode, now or later.")}</p>
        {/* An older Android never answers here, and nothing says so from outside: the phone can be a plain remote for it. */}
        <p className="px-1 text-[13px] leading-snug text-dusk">{t(FULL_REMOTE)}</p>
        <TextButton tone="mist" onPress={driving ? closeSetup : connectThroughGoogle} className="self-center">
          {driving ? t("Open the remote") : connectLabel(name)}
        </TextButton>
      </Rise>
    </Screen>
  );
}

/** Orbit's page in the TV's store, its button pressed: Install, the ring round, Open. */
function StoreArt({ name }: { name?: string }) {
  const still = useReducedMotion();
  const [at, setAt] = useState(still ? 2 : 0);
  useEffect(() => {
    if (still) return;
    const timer = window.setInterval(() => setAt((n) => (n + 1) % 3), 1500);
    return () => window.clearInterval(timer);
  }, [still]);
  return (
    <div aria-hidden="true">
      <TvPicture place={name} title="Orbit OS" height={168}>
        <div className="mt-3 flex items-center gap-3.5">
          <span className="grid h-[58px] w-[58px] shrink-0 place-items-center rounded-[16px] border border-white/12 bg-[radial-gradient(circle_at_35%_30%,#24365f,#0a1020)]">
            <svg width="38" height="38" viewBox="0 0 38 38" fill="none">
              <circle cx="19" cy="19" r="8.5" fill="#74d1ff" />
              <ellipse cx="19" cy="19" rx="16.5" ry="5.4" transform="rotate(-20 19 19)" stroke="#e9b3ff" strokeWidth="1.8" />
            </svg>
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-2">
            <span className="h-1.5 w-3/4 rounded-full bg-white/20" />
            <span className="h-1.5 w-1/2 rounded-full bg-white/12" />
          </span>
          <motion.span
            key={at === 1 ? "going" : "button"}
            initial={still ? false : { scale: 0.92, opacity: 0.6 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.3 }}
            className="grid h-9 min-w-[84px] place-items-center rounded-full bg-snow px-4 text-[12px] font-semibold text-[#0a0f22] shadow-[0_0_0_3px_rgba(116,209,255,0.45)]"
          >
            {at === 0 ? t("Install") : at === 1 ? <Spinner size={16} /> : t("Open")}
          </motion.span>
        </div>
      </TvPicture>
    </div>
  );
}
