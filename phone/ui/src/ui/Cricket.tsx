// Settings › Cricket score. The question it answers: whose wickets shall the TV tell us about? The person taps their
// teams; the TV reads the scores itself and shows them at the top of its screen, whatever is on. The matches that are on
// now stand here too, so there is something to see at once.
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useState } from "react";
import { haptic, tv, type CricketNow } from "../bridge";
import { follows, IPL, NATIONS, TEAMS_MOST, toggled } from "../cricket";
import { t, tm } from "../i18n";
import * as I from "./icons";
import { Sheet, spring } from "./kit";

export function CricketSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [now, setNow] = useState<CricketNow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    return tv.cricket().then(setNow).catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    if (!open) return;
    setNow(null);
    load();
    // The feed has something new every two minutes at most.
    const again = window.setInterval(load, 60_000);
    return () => window.clearInterval(again);
  }, [open, load]);

  const teams = now?.teams ?? [];
  const choose = (name: string) => {
    if (!now) return;
    haptic("light");
    const next = toggled(teams, name);
    const before = now;
    setNow({ ...now, teams: next, matches: now.matches.map((m) => ({ ...m, mine: m.sides.some((s) => follows(next, s.name)) })) });
    tv.cricket(next).then(setNow).catch((e: Error) => {
      haptic("error");
      setNow(before);
      setError(e.message);
    });
  };
  const on = now?.matches.filter((m) => m.live || m.won) ?? [];
  const later = now?.matches.filter((m) => !m.live && !m.won) ?? [];

  return (
    <Sheet open={open} onClose={onClose} title={t("Cricket score")} tall>
      <div className="mx-auto w-full max-w-[420px]">
        <p className="px-1 text-[14px] leading-snug text-muted">{t("Choose your teams. While one of them plays, the TV shows every wicket and the score at the top of its screen, whatever is on.")}</p>
        <AnimatePresence initial={false}>
          {error && (
            <motion.p role="alert" className="pt-3 text-center text-[13.5px] text-rose" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              {tm(error) || t("The TV did not answer.")}
            </motion.p>
          )}
        </AnimatePresence>

        <Teams names={NATIONS} teams={teams} disabled={!now} onPress={choose} translate />
        <h3 className="mt-5 mb-2.5 px-1 text-[15.5px] font-normal">IPL</h3>
        <Teams names={IPL} teams={teams} disabled={!now} onPress={choose} flush />
        {teams.length >= TEAMS_MOST && <p className="mt-2 px-1 text-[12.5px] text-faint">{t("The TV follows {n} teams at most: the one chosen first goes.", { n: TEAMS_MOST })}</p>}

        <h3 className="mt-7 mb-2.5 px-1 text-[15.5px] font-normal">{t("On now")}</h3>
        {!now ? (
          <div className="flex flex-col gap-2.5">
            {[0, 1].map((k) => (
              <span key={k} className="h-[74px] animate-pulse rounded-[20px] bg-white/4" />
            ))}
          </div>
        ) : on.length ? (
          <motion.ul layout className="flex flex-col gap-2.5">
            {[...on].sort((a, b) => Number(b.mine) - Number(a.mine)).map((m) => (
              <motion.li key={m.sides.map((s) => s.name).join("|")} layout transition={spring} className={`rounded-[20px] border px-4 py-3 ${m.mine ? "border-cyan/35 bg-cyan/6" : "border-white/7 bg-white/[0.025]"}`}>
                {m.sides.map((s) => (
                  <button key={s.name} type="button" onClick={() => choose(s.name)} aria-pressed={follows(teams, s.name)} aria-label={follows(teams, s.name) ? t("Stop following {team}", { team: s.name }) : t("Follow {team}", { team: s.name })} className="flex min-h-8 w-full items-center gap-2 text-left">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${s.batting && m.live ? "bg-mint" : "bg-transparent"}`} />
                    <span className={`min-w-0 flex-1 truncate text-[14.5px] ${m.won === s.name || (m.live && s.batting) ? "text-text" : "text-muted"}`}>{s.name}</span>
                    {follows(teams, s.name) && <I.Check size={14} className="shrink-0 text-cyan" />}
                    <span className={`tabular shrink-0 text-[14.5px] ${s.batting && m.live ? "text-text" : "text-muted"}`}>{s.score || "–"}</span>
                  </button>
                ))}
                {m.won && <p className="mt-0.5 pl-3.5 text-[12.5px] text-mint">{t("{team} won", { team: m.won })}</p>}
              </motion.li>
            ))}
          </motion.ul>
        ) : (
          <p className="px-1 text-[14px] text-faint">{t("No match is on right now.")}</p>
        )}
        {later.length > 0 && (
          <>
            <h3 className="mt-6 mb-1.5 px-1 text-[13px] font-medium text-faint">{t("Soon")}</h3>
            <ul className="px-1">
              {later.map((m) => (
                <li key={m.sides.map((s) => s.name).join("|")} className="py-1.5 text-[13.5px] text-muted">
                  {t("{one} against {other}", { one: m.sides[0].name, other: m.sides[1].name })}
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="mt-6 px-1 text-[12.5px] leading-snug text-faint">
          {t("Scores: {source}. The TV reads them itself, only while a team is chosen; nothing about you is sent.", { source: now?.source ?? "ESPNcricinfo" })}
        </p>
      </div>
    </Sheet>
  );
}

function Teams({ names, teams, disabled, onPress, translate = false, flush = false }: { names: readonly string[]; teams: readonly string[]; disabled: boolean; onPress: (name: string) => void; translate?: boolean; flush?: boolean }) {
  return (
    <div className={`flex flex-wrap gap-2 ${flush ? "" : "mt-4"}`}>
      {names.map((name) => {
        const chosen = follows(teams, name);
        return (
          <button
            key={name}
            type="button"
            aria-pressed={chosen}
            disabled={disabled}
            onClick={() => onPress(name)}
            className={`h-10 rounded-full border px-4 text-[13.5px] transition-colors disabled:opacity-50 ${chosen ? "border-cyan bg-cyan/14 text-text" : "border-white/10 bg-white/4 text-muted"}`}
          >
            {translate ? t(name) : name}
          </button>
        );
      })}
    </div>
  );
}
