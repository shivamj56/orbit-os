// The phone's keyboard makes the page shorter (the app shortens it, orbit_screen.dart). Chromium then brings the field
// being typed into back into sight by itself; an iPhone's WebView leaves it under the keyboard.

/** The nearest part around `el` that scrolls and has something to scroll. */
function scroller(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if ((overflowY === "auto" || overflowY === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/** Puts the field that has the keyboard in the middle of what scrolls around it, when it is not all in sight. */
function show() {
  const field = document.activeElement;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
  const around = scroller(field);
  if (!around) return;
  const box = field.getBoundingClientRect();
  const view = around.getBoundingClientRect();
  if (box.top >= view.top && box.bottom <= Math.min(view.bottom, window.innerHeight)) return;
  around.scrollTop += (box.top + box.bottom) / 2 - (view.top + Math.min(view.bottom, window.innerHeight)) / 2;
}

/** Digits as Orbit writes them, whatever the keyboard's own are (Arabic and Persian ones have others). */
export const plainDigits = (text: string) => text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) & 0xf));

/** An address as it is typed: the keypad for numbers has the country's own decimal mark, in many a comma and no dot at all. */
export const typedAddress = (text: string) => plainDigits(text).replace(/[,\u060c\u066b]/g, ".");

/** From the start of the app on. */
export function keepFieldInSight() {
  window.addEventListener("resize", () => requestAnimationFrame(show));
}
