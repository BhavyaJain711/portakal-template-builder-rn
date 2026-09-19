import { describe, expect, it } from "vitest";
import UPNG from "upng-js";
import { base64ToBytes, decodePng, decodePngBase64 } from "../src/image/decode.js";

/**
 * Encode RGBA pixels as a lossless PNG. upng-js picks the smallest colour type
 * that fits, which is what lets each test aim at a specific decode path.
 *
 * Keep fixtures bigger than a few pixels: upng-js's encoder sizes its output
 * buffer as `pixels*4 + 100` and silently truncates on overflow, so a tiny
 * palette image loses its IDAT/IEND and decodes to nothing at all.
 */
function pngBytes(width: number, height: number, rgba: number[]): Uint8Array {
  return new Uint8Array(UPNG.encode([Uint8Array.from(rgba).buffer], width, height, 0));
}

/** The PNG colour type the encoder chose — pins each fixture to its code path. */
function ctypeOf(bytes: Uint8Array): number {
  return UPNG.decode(new Uint8Array(bytes).buffer).ctype;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}

/** A 16x16 image cycling through 3 palette colours, one of them translucent. */
function palettePixels(): number[] {
  const palette = [
    [255, 0, 0, 255],
    [0, 255, 0, 128],
    [0, 0, 255, 255],
  ];
  const rgba: number[] = [];
  for (let i = 0; i < 16 * 16; i++) rgba.push(...palette[i % 3]!);
  return rgba;
}

/** `count` pixels, all distinct colours, the first with the given alpha. */
function distinctColours(count: number, alpha: number): number[] {
  const rgba: number[] = [];
  for (let i = 0; i < count; i++) rgba.push(i & 0xff, i >> 8, 0, i === 0 ? alpha : 255);
  return rgba;
}

describe("base64ToBytes", () => {
  it("round-trips bytes, including padding", () => {
    const bytes = Uint8Array.from([0, 1, 2, 253, 254, 255, 42]);
    expect(base64ToBytes(toBase64(bytes))).toEqual(bytes);
  });

  it("accepts a data URL", () => {
    const bytes = Uint8Array.from([9, 8, 7]);
    expect(base64ToBytes(`data:image/png;base64,${toBase64(bytes)}`)).toEqual(bytes);
  });
});

describe("decodePng", () => {
  it("expands a palette PNG to RGBA, keeping tRNS alpha", () => {
    const pixels = palettePixels();
    const png = pngBytes(16, 16, pixels);

    expect(ctypeOf(png)).toBe(3); // palette + tRNS
    const decoded = decodePng(png);
    expect(decoded.width).toBe(16);
    expect(decoded.height).toBe(16);
    expect(Array.from(decoded.data)).toEqual(pixels);
  });

  it("decodes a truecolour PNG with no alpha channel as opaque", () => {
    const pixels = distinctColours(17 * 17, 255); // 289 colours, so no palette
    const png = pngBytes(17, 17, pixels);

    expect(ctypeOf(png)).toBe(2); // RGB, no alpha channel
    const decoded = decodePng(png);
    expect(decoded.width).toBe(17);
    expect(decoded.height).toBe(17);
    for (let i = 3; i < decoded.data.length; i += 4) expect(decoded.data[i]).toBe(255);
    expect(Array.from(decoded.data.subarray(0, 8))).toEqual(pixels.slice(0, 8));
  });

  it("keeps a real alpha channel", () => {
    const pixels = distinctColours(17 * 17, 128);
    const png = pngBytes(17, 17, pixels);

    expect(ctypeOf(png)).toBe(6); // RGBA
    expect(Array.from(decodePng(png).data)).toEqual(pixels);
  });

  it("decodes a view with a non-zero byteOffset", () => {
    const pixels = palettePixels();
    const png = pngBytes(16, 16, pixels);
    const padded = new Uint8Array(png.length + 8);
    padded.set(png, 8);

    expect(Array.from(decodePng(padded.subarray(8)).data)).toEqual(pixels);
  });

  it("decodes from base64", () => {
    const pixels = palettePixels();
    const decoded = decodePngBase64(toBase64(pngBytes(16, 16, pixels)));

    expect(Array.from(decoded.data)).toEqual(pixels);
  });
});
