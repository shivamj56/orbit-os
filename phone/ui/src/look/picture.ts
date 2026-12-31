// A picture on its way to the TV's Home (phone/SPEC.md, "Home's look"): the part of it the person chose, in full HD, and
// sent in pieces the TV's door takes.
import { tv } from "../bridge";
import { drawSky, grain, type Sky } from "./skies";

/** The TV's picture is made this large, whatever the TV: it scales it once, when it loads it. */
export const FULL = { w: 1920, h: 1080 } as const;
/** Bytes in one piece: as base64 it stays under the door's 64 KB, with the rest of the request. */
export const PIECE = 45 * 1024;

/** Which part of a photo fills the TV: how near (1: all of it that fits), and where its middle is (0 to 1 each way). */
export interface Crop {
  near: number;
  x: number;
  y: number;
}

export const WHOLE: Crop = { near: 1, x: 0.5, y: 0.5 };

/** What of a `w` by `h` photo is shown, in the photo's own pixels: always 16:9, never past an edge. */
export function shownPart(w: number, h: number, crop: Crop): { x: number; y: number; w: number; h: number } {
  const wide = w / h > FULL.w / FULL.h;
  const near = Math.min(4, Math.max(1, crop.near));
  const sh = (wide ? h : (w * FULL.h) / FULL.w) / near;
  const sw = (sh * FULL.w) / FULL.h;
  const keep = (middle: number, size: number, all: number) => Math.min(all - size, Math.max(0, middle * all - size / 2));
  return { x: keep(crop.x, sw, w), y: keep(crop.y, sh, h), w: sw, h: sh };
}

/** A crop moved by a finger, by that much of the frame (1: a whole frame's width or height). */
export function moved(w: number, h: number, crop: Crop, dx: number, dy: number): Crop {
  const part = shownPart(w, h, crop);
  const x = (part.x + part.w / 2 - dx * part.w) / w;
  const y = (part.y + part.h / 2 - dy * part.h) / h;
  // Kept where a picture can be: a finger that goes on past the edge has nothing to undo on its way back.
  const next = shownPart(w, h, { ...crop, x, y });
  return { ...crop, x: (next.x + next.w / 2) / w, y: (next.y + next.h / 2) / h };
}

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const made = document.createElement("canvas");
  made.width = FULL.w;
  made.height = FULL.h;
  return [made, made.getContext("2d", { willReadFrequently: true })!];
}

const asJpeg = (made: HTMLCanvasElement) =>
  new Promise<Uint8Array>((done, failed) =>
    made.toBlob(async (blob) => (blob ? done(new Uint8Array(await blob.arrayBuffer())) : failed(new Error("no picture"))), "image/jpeg", 0.86),
  );

export function photoJpeg(photo: HTMLImageElement, crop: Crop): Promise<Uint8Array> {
  const [made, c] = canvas();
  const part = shownPart(photo.naturalWidth, photo.naturalHeight, crop);
  c.imageSmoothingQuality = "high";
  c.drawImage(photo, part.x, part.y, part.w, part.h, 0, 0, FULL.w, FULL.h);
  return asJpeg(made);
}

export function skyJpeg(sky: Sky): Promise<Uint8Array> {
  const [made, c] = canvas();
  drawSky(c, FULL.w, FULL.h, sky);
  grain(c, FULL.w, FULL.h);
  return asJpeg(made);
}

function base64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

/** The picture to the TV, piece by piece; `onWay` hears how far it is (0 to 1). The last piece puts it behind Home. */
export async function sendPicture(bytes: Uint8Array, onWay: (part: number) => void = () => {}): Promise<void> {
  const of = Math.ceil(bytes.length / PIECE);
  const id = Array.from({ length: 10 }, () => Math.floor(Math.random() * 36).toString(36)).join("");
  for (let part = 0; part < of; part++) {
    await tv.wallpaper(id, part, of, base64(bytes.subarray(part * PIECE, (part + 1) * PIECE)));
    onWay((part + 1) / of);
  }
}
