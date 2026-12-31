// On the remote, once for each new Orbit: the TV runs an older one than this phone brings. Put away, it stays in
// Settings › This TV.
import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { haptic, type Status, type TvState } from "../bridge";
import { t } from "../i18n";
import { TV_BUILD } from "../setup/build";
import { openSetup, updateFrom } from "../setup/flow";
import * as I from "./icons";
import { spring } from "./kit";

const KEY = "orbit-update-seen";
const seen = () => {
  try {
    return Number(localStorage.getItem(KEY)) >= TV_BUILD;
  } catch {
    return false;
  }
};

export function NewForTv({ state, status }: { state: TvState | null; status: Status }) {
  const [away, setAway] = useState(seen);
  // Only at home: the update goes over the TV's Wi-Fi. The TV's own app store does it by itself, for what came from there.
  const show = !away && status.via !== "cloud" && updateFrom(state) === "phone";
  const put = () => {
    try {
      localStorage.setItem(KEY, String(TV_BUILD));
    } catch {
      /* asked again next time */
    }
    setAway(true);
  };
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={spring} className="overflow-hidden">
          <div className="mt-3 flex items-center gap-3 rounded-[20px] border border-cyan/25 bg-cyan/6 py-2 pr-2 pl-4">
            <I.Planet size={20} className="shrink-0 text-cyan" />
            <p className="min-w-0 flex-1 text-[13.5px] leading-snug">{t("There is something new for your TV")}</p>
            <button
              type="button"
              onClick={() => {
                haptic("light");
                put();
                openSetup("update", status.tv);
              }}
              className="h-9 shrink-0 rounded-full bg-text px-4 text-[13.5px] font-medium text-ink"
            >
              {t("What's new")}
            </button>
            <button type="button" aria-label={t("Not now")} onClick={put} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted">
              <I.Close size={15} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
