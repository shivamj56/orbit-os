// "Update Orbit on this TV": a TV that was set up with an earlier Orbit gets the TV apps this phone brings (`orbit-setup.sh
// update`), and nothing else on it changes. The question it answers: what is new for my TV, and how do I get it?
import { finishUpdate, startUpdate, tvName, updateAgain, useSetup } from "../../setup/flow";
import { runWentWell, updateRows, whatStopped } from "../../setup/lines";
import { useWorld } from "../../store";
import * as I from "../icons";
import { Ring, StepRow, runPercent } from "./Install";
import { Brand, Card, DoneMark, Lead, Primary, Rise, Screen, TextButton, Title } from "./parts";
import { CloseDevCard, NeedsWifi, Sure } from "./shared";
import { closeSetup } from "../../setup/flow";
import { t, tm } from "../../i18n";

const UpdateBrand = () => <Brand aside={<span className="text-[13px] tracking-[0.3px] text-dusk">{t("Update")}</span>} />;

export function UpdateIntro() {
  const f = useSetup();
  if (f.tv?.address === "cloud") {
    return (
      <NeedsWifi brand={<UpdateBrand />} title={t("Updating needs the home Wi-Fi")}>
        {t("Orbit brings the new apps over the Wi-Fi the TV is on. Join this phone to it, then open this again.")}
      </NeedsWifi>
    );
  }
  return (
    <Screen label={t("Update Orbit on this TV")} top={28}>
      <UpdateBrand />
      <Rise className="mt-8">
        <span
          className="grid h-14 w-14 place-items-center rounded-[20px] border border-ice/28 text-ice"
          style={{ background: "linear-gradient(145deg, rgba(116,209,255,0.18), rgba(233,179,255,0.12))" }}
        >
          <I.Planet size={28} />
        </span>
      </Rise>
      <Rise className="mt-[18px] flex flex-col gap-2.5">
        <Title>{t("There is something new for your TV")}</Title>
        <Lead>{t("The Orbit on this TV is older than the one on this phone. It takes a minute, and everything you chose stays.")}</Lead>
      </Rise>
      <Rise className="mt-5">
        <Card className="flex flex-col gap-3 p-4">
          <Sure>{t("Kids' time: a limit for every day, and apps that ask for a PIN")}</Sure>
          <Sure>{t("Your own photo behind Home, and four layouts")}</Sure>
          <Sure>{t("Messages from your phone, on the TV")}</Sure>
          <Sure>{t("The TV's memory, and one tap to close what was left open")}</Sure>
        </Card>
      </Rise>
      {f.conn.state !== "connected" && (
        <Rise className="mt-4">
          <p className="text-[13.5px] leading-snug text-dusk">{t("The TV's USB debugging has to be on for this. The next screen shows how.")}</p>
        </Rise>
      )}
      <Rise className="mt-auto flex flex-col gap-1.5 pt-6">
        <Primary onPress={startUpdate}>{t("Update the TV")}</Primary>
        <TextButton tone="mist" onPress={closeSetup}>
          {t("Not now")}
        </TextButton>
      </Rise>
    </Screen>
  );
}

export function Updating() {
  const f = useSetup();
  const { phone } = useWorld();
  return (
    <Screen label={t("Updating Orbit on the TV")} top={28}>
      <UpdateBrand />
      <Rise className="mt-[26px] flex shrink-0 items-center justify-center" style={{ height: "clamp(160px, 27vh, 230px)" }}>
        <Ring value={f.run.order.length ? Math.max(40, runPercent(f)) : Math.round(f.pushed * 38)} sub={f.pushed < 1 ? t("sending Orbit to the TV") : t("installing")} />
      </Rise>
      <Rise className="mt-2.5 flex flex-col items-center gap-1.5 text-center">
        <Title size={26} className="tracking-[-0.4px]">
          {t("Updating Orbit on the TV")}
        </Title>
        <Lead>{t("Keep the TV on and this app open.")}</Lead>
      </Rise>
      <Rise className="mt-[22px]">
        <Card className="flex flex-col gap-1 px-4 py-2.5" aria-live="polite">
          {updateRows(f.run, phone.liveTv).map((r) => (
            <StepRow key={r.key} row={r} />
          ))}
        </Card>
      </Rise>
    </Screen>
  );
}

export function Updated() {
  const f = useSetup();
  const { phone } = useWorld();
  const ok = !f.runError && runWentWell(f.run);
  const stopped = whatStopped(f.run, "update");
  const name = tvName(f);
  return (
    <Screen label={ok ? t("Your TV has the new Orbit") : t("The update stopped")} top={28}>
      <UpdateBrand />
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
        <Title>{ok ? t("Your TV has the new Orbit") : t("The update stopped")}</Title>
        <Lead>
          {ok
            ? t("Settings › This TV has all of it: Kids' time, your photo, the TV's care.")
            : f.runError
              ? t("The connection to {tv} closed before it finished. The Orbit it has still works.", { tv: name === "your TV" ? t("the TV") : name })
              : t("The Orbit the TV has still works.")}
        </Lead>
      </Rise>
      <Rise className="mt-5">
        <Card className="flex flex-col gap-1 px-4 py-2.5">
          {ok || f.run.order.length > 1 ? (
            updateRows(f.run, phone.liveTv).map((r) => <StepRow key={r.key} row={r} />)
          ) : (
            <p className="py-1.5 text-[15px] leading-snug text-snow">{tm(f.runError ?? stopped.detail ?? stopped.text)}</p>
          )}
        </Card>
      </Rise>
      {ok && (
        <Rise className="mt-4">
          <CloseDevCard />
        </Rise>
      )}
      <Rise className="mt-auto flex flex-col gap-1.5 pt-6">
        <Primary onPress={ok ? finishUpdate : updateAgain} busy={f.closing}>
          {ok ? t("Done") : t("Try again")}
        </Primary>
        {!ok && (
          <TextButton tone="mist" onPress={finishUpdate}>
            {t("Close")}
          </TextButton>
        )}
      </Rise>
    </Screen>
  );
}
