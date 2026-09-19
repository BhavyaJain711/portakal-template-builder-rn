/**
 * Render an inline image descriptor as an SVG path so the builder can show a
 * faithful monochrome thumbnail. Delegates to portakal-lite's
 * `monochromeToSvgPath`, which caps the rendered resolution and emits a single
 * path element — no node explosion, and the same pixels the printer receives.
 */

import { monochromeToSvgPath } from "portakal-lite";
import { parseBitmap } from "portakal-template";

export interface BitmapPath {
  /** SVG path data in dot coordinates (viewBox: 0 0 width height). */
  path: string;
  width: number;
  height: number;
}

/** Build an SVG path for a descriptor. Throws `TemplateError` if it is malformed. */
export function descriptorToPath(src: string, maxDimension?: number): BitmapPath {
  const bitmap = parseBitmap(src);
  return {
    path: monochromeToSvgPath(bitmap, maxDimension != null ? { maxDimension } : {}),
    width: bitmap.width,
    height: bitmap.height,
  };
}
