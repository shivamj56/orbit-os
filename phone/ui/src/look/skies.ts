// Pictures for the TV's Home that Orbit draws itself: six skies in the TV's own light. Each is drawn on the phone, small
// for the row they are chosen from and in full HD for the TV, which gets it like any photo. No file of theirs is kept.
import { mark } from "../i18n";

export interface Sky {
  id: string;
  name: string;
  /** The sky from the top down, as [place, colour]. */
  air: [number, string][];
  /** Lights in it: x, y, size (all in screen widths; y from the top), colour, strength. */
  lights: [number, number, number, string, number][];
  stars: number;
  /** Hills at the foot: how high (0 to 1 from the top), how rough, the colour. */
  hills: [number, number, string][];
}

export const SKIES: Sky[] = [
  {
    id: "aurora",
    name: mark("Northern lights"),
    air: [[0, "#050b18"], [0.55, "#0a1f2c"], [1, "#0d2a2c"]],
    lights: [[0.22, 0.2, 0.34, "#3de0a6", 0.42], [0.5, 0.14, 0.4, "#2fb6c9", 0.38], [0.78, 0.22, 0.32, "#8a6bff", 0.34], [0.38, 0.3, 0.22, "#66f0c0", 0.24]],
    stars: 190,
    hills: [[0.8, 0.05, "#06151a"], [0.89, 0.035, "#030a0d"]],
  },
  {
    id: "dusk",
    name: mark("Dusk"),
    air: [[0, "#1a1c46"], [0.4, "#5b2f66"], [0.66, "#b9536b"], [0.84, "#f0a06e"], [1, "#f6c28a"]],
    lights: [[0.66, 0.44, 0.3, "#ffd7a1", 0.55], [0.2, 0.12, 0.42, "#3a3f8f", 0.4]],
    stars: 60,
    hills: [[0.7, 0.06, "#4b2a55"], [0.8, 0.06, "#2a1a3c"], [0.9, 0.05, "#120c20"]],
  },
  {
    id: "deep",
    name: mark("Deep sea"),
    air: [[0, "#0a4a6e"], [0.45, "#063352"], [1, "#021322"]],
    lights: [[0.5, -0.02, 0.5, "#6fd6ff", 0.42], [0.24, 0.05, 0.3, "#2fa4d8", 0.3], [0.82, 0.4, 0.3, "#0f6f8f", 0.3]],
    stars: 0,
    hills: [[0.88, 0.04, "#031a2b"], [0.94, 0.03, "#010b14"]],
  },
  {
    id: "nebula",
    name: mark("Nebula"),
    air: [[0, "#0b0820"], [0.6, "#120a2c"], [1, "#07060f"]],
    lights: [[0.3, 0.24, 0.36, "#a14bff", 0.4], [0.68, 0.34, 0.34, "#ff5fae", 0.32], [0.5, 0.2, 0.2, "#6fb4ff", 0.34], [0.86, 0.1, 0.24, "#3b49d8", 0.32]],
    stars: 320,
    hills: [],
  },
  {
    id: "ember",
    name: mark("Ember"),
    air: [[0, "#120a10"], [0.55, "#3a1214"], [1, "#7a2a12"]],
    lights: [[0.5, 0.62, 0.5, "#ff7a2e", 0.5], [0.16, 0.5, 0.26, "#ff4d3d", 0.26], [0.84, 0.52, 0.28, "#ffb24d", 0.26]],
    stars: 90,
    hills: [[0.86, 0.05, "#210a0b"], [0.93, 0.035, "#0d0506"]],
  },
  {
    id: "mist",
    name: mark("Morning mist"),
    air: [[0, "#6f8fae"], [0.5, "#a7b9c6"], [1, "#d9d6cd"]],
    lights: [[0.7, 0.16, 0.34, "#fff3da", 0.55], [0.2, 0.36, 0.34, "#e6eef2", 0.35]],
    stars: 0,
    hills: [[0.6, 0.05, "#8ea3b1"], [0.7, 0.055, "#6b8494"], [0.81, 0.05, "#47606f"], [0.91, 0.04, "#273b47"]],
  },
];

/** The same sky every time, small and large alike. */
function dice(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const seedOf = (id: string) => [...id].reduce((n, c) => n * 31 + c.charCodeAt(0), 7);

/** A colour with its strength: "#74d1ff", 0.4 -> "rgba(116,209,255,0.4)". */
export function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

export function drawSky(c: CanvasRenderingContext2D, w: number, h: number, sky: Sky) {
  const next = dice(seedOf(sky.id));
  const air = c.createLinearGradient(0, 0, 0, h);
  for (const [at, colour] of sky.air) air.addColorStop(at, colour);
  c.fillStyle = air;
  c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = "lighter";
  for (const [x, y, size, colour, strength] of sky.lights) {
    const light = c.createRadialGradient(x * w, y * w, 0, x * w, y * w, size * w);
    // Four stops of a bell: a plain fade from the middle shows its own edge.
    light.addColorStop(0, rgba(colour, strength));
    light.addColorStop(0.35, rgba(colour, strength * 0.62));
    light.addColorStop(0.7, rgba(colour, strength * 0.16));
    light.addColorStop(1, rgba(colour, 0));
    c.fillStyle = light;
    c.fillRect(0, 0, w, h);
  }
  c.globalCompositeOperation = "source-over";
  for (let i = 0; i < sky.stars; i++) {
    const x = next() * w;
    const y = next() ** 1.4 * h * 0.8;
    const size = (0.4 + next() * 1.1) * (w / 1920) * 1.4;
    c.fillStyle = `rgba(255,255,255,${(0.15 + next() * 0.6) * (1 - y / h)})`;
    c.beginPath();
    c.arc(x, y, Math.max(0.35, size), 0, Math.PI * 2);
    c.fill();
  }
  for (const [high, rough, colour] of sky.hills) {
    const a = next() * 6;
    const b = next() * 6;
    c.fillStyle = colour;
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= 100; x++) {
      const t = x / 100;
      c.lineTo(t * w, h * (high - rough * (0.6 * Math.sin(t * 7 + a) + 0.3 * Math.sin(t * 17 + b) + 0.1 * Math.sin(t * 41 + a * 2))));
    }
    c.lineTo(w, h);
    c.closePath();
    c.fill();
  }
}

/** A grain of about one colour step: a long dark fade shows bands on a TV without it. */
export function grain(c: CanvasRenderingContext2D, w: number, h: number) {
  const picture = c.getImageData(0, 0, w, h);
  const px = picture.data;
  let s = 1;
  for (let i = 0; i < px.length; i += 4) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const n = ((s >>> 16) & 3) - 1.5;
    px[i] += n;
    px[i + 1] += n;
    px[i + 2] += n;
  }
  c.putImageData(picture, 0, 0);
}
