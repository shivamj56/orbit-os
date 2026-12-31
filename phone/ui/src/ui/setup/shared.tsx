// Pieces of the screens that change a TV which is set up already ("Apps on the TV", "Update Orbit on this TV").
import type { ReactNode } from "react";
import type { Status } from "../../bridge";
import { closeSetup, setCloseDev, useSetup, type Flow } from "../../setup/flow";
import * as I from "../icons";
import { Card, Lead, Primary, Rise, Screen, Switch, Title } from "./parts";
import { mark, t } from "../../i18n";

/** The phone reaches the TV from anywhere, but this goes over the TV's own Wi-Fi. */
export function NeedsWifi({ brand, title, children }: { brand: ReactNode; title: string; children: ReactNode }) {
  return (
    <Screen label={title} top={28}>
      {brand}
      <Rise className="mt-10">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-ice/12 text-ice">
          <I.Wifi size={28} />
        </span>
      </Rise>
      <Rise className="mt-[18px] flex flex-col gap-2.5">
        <Title>{title}</Title>
        <Lead>{children}</Lead>
      </Rise>
      <Rise className="mt-auto pt-6">
        <Primary onPress={closeSetup}>{t("Close")}</Primary>
      </Rise>
    </Screen>
  );
}

/** What a TV from before Android 13 does without: said on the plan, and beside the way through the TV's app store. */
export const FULL_REMOTE = mark("Orbit's full remote on this phone needs Android 13 on the TV.");

/** The phone is this TV's remote already, through Google's own remote (the TV has no Orbit OS yet, or no door for it). */
export const reachedAsRemote = (f: Pick<Flow, "tv">, status: Status) =>
  status.state === "connected" && status.tv?.kind === "androidtv" && status.tv.address === f.tv?.address;

/** A thing the person can be sure of. */
export function Sure({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <I.Check size={18} strokeWidth={2.2} className="mt-0.5 shrink-0 text-sage" />
      <span className="text-[15px] leading-[1.45] text-haze">{children}</span>
    </div>
  );
}

/** Offered when the work is done: the TV's debugging goes off with "Done". */
export function CloseDevCard() {
  const f = useSetup();
  return (
    <Card className="flex items-center gap-3.5 rounded-[18px] p-4">
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <span className="text-[15px] font-semibold">{t("Close developer mode")}</span>
        <span className="text-[13px] leading-[1.4] text-mist">{t("Recommended. It shuts the door Orbit used.")}</span>
      </div>
      <Switch on={f.closeDev} onChange={setCloseDev} label={t("Close developer mode")} />
    </Card>
  );
}
