// The guide, as games have it: a hand that shows the next gesture, and an arrow to a place worth knowing. A step shows
// until the person has done it once, then never again on this phone. It only points: nothing waits for it, and every
// touch goes straight through to what is under it.
import { useEffect, useState } from "react";

/** "tap": choose a TV on the compatibility page. "swipe": read down one TV's page. "entry": where to find it again. */
export type GuideStep = "tap" | "swipe" | "entry";

const KEY = "orbit-guide";
/** The arrow points at the way back for this many starts of the app, then stops even if nobody followed it. */
const ENTRY_STARTS = 3;

interface Kept {
  done: GuideStep[];
  /** Starts of the app at which the arrow showed. */
  entry: number;
}

function load(): Kept {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) || "{}") as Partial<Kept>;
    return { done: Array.isArray(kept.done) ? kept.done : [], entry: Number(kept.entry) || 0 };
  } catch {
    return { done: [], entry: 0 };
  }
}

let kept = load();
/** The arrow showed at this start of the app already (it counts once). */
let counted = false;
const subscribers = new Set<() => void>();

function save(next: Kept) {
  kept = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* kept for this run only */
  }
  subscribers.forEach((f) => f());
}

/** The person did it: the step never shows again. */
export function guideDone(step: GuideStep) {
  if (!kept.done.includes(step)) save({ ...kept, done: [...kept.done, step] });
}

/** Still to be shown to this person. */
export const guideWaits = (step: GuideStep) => !kept.done.includes(step) && (step !== "entry" || counted || kept.entry < ENTRY_STARTS);

/**
 * True while `step` should be on screen: `when` it makes sense, a moment after (so what it points at is in place), and
 * until the person touches the screen or has done it.
 */
export function useGuide(step: GuideStep, when: boolean, delay = 700): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!when || !guideWaits(step)) return;
    const timer = window.setTimeout(() => setOn(true), delay);
    // A hand in the way of someone who is already busy is no help: any touch puts it away for now.
    const touched = () => {
      window.clearTimeout(timer);
      setOn(false);
    };
    const check = () => {
      if (!guideWaits(step)) touched();
    };
    if (step !== "entry") window.addEventListener("pointerdown", touched, { capture: true });
    subscribers.add(check);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", touched, { capture: true });
      subscribers.delete(check);
      setOn(false);
    };
  }, [step, when, delay]);
  return on;
}

/** The arrow is on screen: once per start of the app, it counts. */
export function countEntry() {
  if (counted) return;
  counted = true;
  save({ ...kept, entry: kept.entry + 1 });
}
