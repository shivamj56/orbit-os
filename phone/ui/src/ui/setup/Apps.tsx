// Settings › Look after the TV › "Apps on the TV": switching apps off, or on again, on a TV that is already set up. The
// question it answers: which of the TV's own apps run here, and which do not? The list is the catalog's (only what is
// safe to switch), the run is the TV's own `orbit-setup.sh apps`, and Undo still puts all of it back.
import { useState } from "react";
import {
  back,
  changeApps,
  changeMoreApps,
  chooseApps,
  closeSetup,
  finishApps,
  setTvApp,
  tvName,
  useSetup,
  useTvApps,
} from "../../setup/flow";
import { appsRows, runWentWell, whatStopped } from "../../setup/lines";
import { appChanges } from "../../setup/plan";
import * as I from "../icons";
import { Ring, StepRow } from "./Install";
import { Brand, Card, DoneMark, Lead, Primary, Rise, Screen, SectionLabel, StepBar, Switch, TextButton, Title } from "./parts";
import { CloseDevCard, NeedsWifi, Sure } from "./shared";
import { t, tm, tn } from "../../i18n";

const AppsBrand = () => <Brand aside={<span className="text-[13px] tracking-[0.3px] text-dusk">{t("Apps on the TV")}</span>} />;

export function AppsIntro() {
  const f = useSetup();
  if (f.tv?.address === "cloud") {
    return (
      <NeedsWifi brand={<AppsBrand />} title={t("Switching apps needs the home Wi-Fi")}>
        {t("Orbit switches the TV's apps over the Wi-Fi it is on. Join this phone to the TV's Wi-Fi, then open this again.")}
      </NeedsWifi>
    );
  }
  return (
    <Screen label={t("Apps on the TV")} top={28}>
      <AppsBrand />
      <Rise className="mt-8">
        <span
          className="grid h-14 w-14 place-items-center rounded-[20px] border border-ice/28 text-ice"
          style={{ background: "linear-gradient(145deg, rgba(116,209,255,0.18), rgba(233,179,255,0.12))" }}
        >
          <I.Apps size={28} />
        </span>
      </Rise>
      <Rise className="mt-[18px] flex flex-col gap-2.5">
        <Title>{t("Switch the TV's apps off, or on again")}</Title>
        <Lead>{t("An app that is off takes no memory and shows no ads. One you miss is back in a moment.")}</Lead>
      </Rise>
      <Rise className="mt-5">
        <Card className="flex flex-col gap-3 p-4">
          <Sure>{t("Only apps the TV does not need are listed")}</Sure>
          <Sure>{t("Nothing is deleted: an app that is off stays on the TV")}</Sure>
          <Sure>{t("Undo Orbit OS still puts everything back as it was")}</Sure>
        </Card>
      </Rise>
      {f.conn.state !== "connected" && (
        <Rise className="mt-4">
          <p className="text-[13.5px] leading-snug text-dusk">{t("The TV's USB debugging has to be on for this. The next screen shows how.")}</p>
        </Rise>
      )}
      <Rise className="mt-auto flex flex-col gap-1.5 pt-6">
        <Primary onPress={chooseApps} busy={f.continuing}>
          {t("Choose the apps")}
        </Primary>
        <TextButton tone="mist" onPress={closeSetup}>
          {t("Not now")}
        </TextButton>
      </Rise>
    </Screen>
  );
}

/** What the button says it will do: "Switch off 2 apps", "Turn on 1 app", or both. */
function doWords(off: number, on: number): string {
  if (off && on) return tn(off + on, "Change {n} app", "Change {n} apps");
  if (on) return tn(on, "Turn on {n} app", "Turn on {n} apps");
  if (off) return tn(off, "Switch off {n} app", "Switch off {n} apps");
  return t("Nothing changed yet");
}

/** The screen's own bottom margin (Screen, parts.tsx). */
const FOOT = "max(28px, var(--inset-bottom))";

export function AppsChoose() {
  const f = useSetup();
  const groups = useTvApps(f);
  const { wanted } = f.apps;
  const { off, on } = appChanges(groups, wanted);
  const isOn = (pkg: string, now: boolean) => wanted[pkg] ?? now;
  const all = groups.flatMap((g) => g.items);
  const running = all.filter((i) => isOn(i.pkg, i.on)).length;
  return (
    <Screen label={t("Apps on the TV")}>
      <StepBar step={3} total={3} onBack={back} />
      <Rise className="mt-5 flex flex-col gap-1.5">
        <Title>{t("Apps on the TV")}</Title>
        <Lead>
          {all.length
            ? t("{on} on, {off} switched off. Nothing changes until you press the button.", { on: running, off: all.length - running })
            : t("Nothing on this TV needs switching off.")}
        </Lead>
      </Rise>
      {groups.map((g) => (
        <Rise key={g.id} className="mt-[18px]">
          <SectionLabel>{t(g.label)}</SectionLabel>
          <Card className="mt-2 divide-y divide-white/6 rounded-[18px] px-4">
            {g.items.map((i) => {
              const now = isOn(i.pkg, i.on);
              const moved = now !== i.on;
              return (
                <div key={i.pkg} className="flex min-h-[60px] items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className={`text-[15px] leading-snug ${now ? "text-snow" : "text-mist"}`}>{t(i.label)}</p>
                    <p className={`truncate text-[12px] ${moved ? "text-cyan" : "text-dusk"}`}>
                      {moved ? (now ? t("Will be switched on") : t("Will be switched off")) : now ? t("On") : t("Off")}
                    </p>
                  </div>
                  <Switch on={now} onChange={(v) => setTvApp(i.pkg, v)} label={t(i.label)} />
                </div>
              );
            })}
          </Card>
          <p className="mt-2 px-1 text-[12.5px] leading-snug text-dusk">{t(g.about)}</p>
        </Rise>
      ))}
      {/* Always in reach over a long list; it covers the screen's own bottom margin too, so no row shows below it. */}
      <div
        className="sticky z-10 -mx-6 mt-auto bg-linear-to-t from-night from-75% to-transparent px-6 pt-8"
        style={{ bottom: `calc(-1 * ${FOOT})`, marginBottom: `calc(-1 * ${FOOT})`, paddingBottom: FOOT }}
      >
        <Primary onPress={changeApps} disabled={!off.length && !on.length}>
          {doWords(off.length, on.length)}
        </Primary>
      </div>
    </Screen>
  );
}

export function AppsChanging() {
  const f = useSetup();
  const percent = f.run.done ? 100 : f.run.progress > 0 ? Math.max(40, f.run.progress) : f.run.order.length ? 45 : Math.round(f.pushed * 36);
  return (
    <Screen label={t("Changing the TV's apps")} top={28}>
      <AppsBrand />
      <Rise className="mt-[26px] flex shrink-0 items-center justify-center" style={{ height: "clamp(160px, 27vh, 230px)" }}>
        <Ring value={percent} sub={f.pushed < 1 ? t("sending Orbit Setup") : t("switching")} />
      </Rise>
      <Rise className="mt-2.5 flex flex-col items-center gap-1.5 text-center">
        <Title size={26} className="tracking-[-0.4px]">
          {t("Changing the TV's apps")}
        </Title>
        <Lead>{t("Keep the TV on and this app open.")}</Lead>
      </Rise>
      <Rise className="mt-[22px]">
        <Card className="flex flex-col gap-1 px-4 py-2.5" aria-live="polite">
          {appsRows(f.run, f.apps.on, f.apps.off).map((r) => (
            <StepRow key={r.key} row={r} />
          ))}
        </Card>
      </Rise>
    </Screen>
  );
}

export function AppsChanged() {
  const f = useSetup();
  // What the run did, kept while "Change more" starts a new one.
  const [{ rows, ok, stopped }] = useState(() => ({
    rows: appsRows(f.run, f.apps.on, f.apps.off),
    ok: !f.runError && runWentWell(f.run),
    stopped: f.runError ?? (f.run.done?.ok ? null : whatStopped(f.run, "apps", f.apps.off).text),
  }));
  return (
    <Screen label={ok ? t("The TV's apps are changed") : t("Not everything changed")} top={28}>
      <AppsBrand />
      <Rise className="mt-8">
        {ok ? (
          <DoneMark size={56} />
        ) : (
          <span className="grid h-14 w-14 place-items-center rounded-full bg-ice/12 text-ice">
            <I.Alert size={28} />
          </span>
        )}
      </Rise>
      <Rise className="mt-[18px] flex flex-col gap-2.5">
        <Title>{ok ? t("The TV's apps are changed") : t("Not everything changed")}</Title>
        <Lead>
          {ok
            ? t("{tv} keeps it this way, also after a restart.", { tv: tvName(f) === "your TV" ? t("The TV") : tvName(f) })
            : stopped
              ? tm(stopped)
              : t("The rest is as it was, and nothing is broken. You can try once more.")}
        </Lead>
      </Rise>
      <Rise className="mt-5">
        <Card className="flex flex-col gap-1 px-4 py-2.5">
          {rows.map((r) => (
            <StepRow key={r.key} row={r} />
          ))}
        </Card>
      </Rise>
      <Rise className="mt-4">
        <CloseDevCard />
      </Rise>
      <Rise className="mt-auto flex flex-col gap-1.5 pt-6">
        <Primary onPress={finishApps} busy={f.closing}>
          {t("Done")}
        </Primary>
        <TextButton tone="mist" onPress={changeMoreApps}>
          {ok ? t("Change more apps") : t("Try again")}
        </TextButton>
      </Rise>
    </Screen>
  );
}
