/**
 * PNG decoding for the image picker. Expo ImageManipulator resizes the picked
 * photo and saves it as a base64 PNG; React Native has no canvas or zlib, so we
 * decode those bytes in JS (upng-js) and hand normalised RGBA pixels to
 * `toMonochromeBitmap` in portakal-lite.
 *
 * upng-js rather than fast-png, deliberately: fast-png builds a
 * `TextDecoder("latin1")` at module scope, which Hermes rejects outright, so
 * importing it crashed the app at import time on iOS/Android. upng-js is pure
 * JS and reaches for nothing beyond Uint8Array/ArrayBuffer.
 *
 * `toRGBA8` normalises every PNG colour type — palette (+ tRNS), greyscale at
 * 1/2/4/8/16-bit, RGB, RGBA, Adam7 interlace — to 8-bit RGBA, so the dither
 * step gets a single input shape regardless of what the encoder produced.
 */

import UPNG from "upng-js";
import { base64ToBytes } from "portakal-lite";

export interface DecodedImage {
  /** Interleaved RGBA, 4 bytes per pixel. */
  data: Uint8Array;
  width: number;
  height: number;
}

/**
 * Decode standard base64 (optionally a `data:` URL) without Buffer/atob.
 * Re-exported from portakal-lite so this package has one implementation.
 */
export { base64ToBytes };

/** Decode a base64 PNG into 8-bit RGBA pixels. */
export function decodePngBase64(base64: string): DecodedImage {
  return decodePng(base64ToBytes(base64));
}

/** Decode PNG bytes into 8-bit RGBA pixels. */
export function decodePng(bytes: Uint8Array): DecodedImage {
  // upng-js reads through an ArrayBuffer, so give it a buffer holding exactly
  // this view's bytes — the copy also covers views with a non-zero byteOffset.
  const png = UPNG.decode(new Uint8Array(bytes).buffer);
  const rgba = UPNG.toRGBA8(png)[0];
  return { data: new Uint8Array(rgba!), width: png.width, height: png.height };
}
