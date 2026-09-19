/**
 * SVG support for the image picker.
 *
 * Everything platform-specific — turning markup into pixels — lives in
 * `./svgNative`, which is imported lazily so this module stays loadable in a
 * plain Node test process. What is left here is portable: reading the markup,
 * deciding how many dots to render it at, and nothing else.
 *
 * Rasterization targets the label's own dot grid (the editor's cell box), so
 * vector art is rendered at final size instead of being resampled afterwards —
 * resampling a raster is what produces stair-stepped edges.
 */

import type { DecodedImage } from "./decode.js";
import { base64ToBytes } from "./decode.js";
import type { ImageSource } from "./pick.js";

/** The box, in printer dots, that an SVG must fit inside. */
export interface SvgBox {
  maxWidth: number;
  maxHeight: number;
}

/** Only the root element is inspected, so this is plenty of lookahead. */
const ROOT_TAG_BYTES = 8192;

/** Read an attribute from the root `<svg>` tag, single or double quoted. */
function attr(root: string, name: string): string | null {
  const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(root);
  return match ? (match[1] ?? match[2] ?? null) : null;
}

/** A length we can turn into a pixel count; null for percentages and junk. */
function parseLength(value: string | null): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (trimmed.endsWith("%")) return null;
  const match = /^([0-9]*\.?[0-9]+)/.exec(trimmed);
  if (!match) return null;
  const n = Number.parseFloat(match[1]!);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * The root `<svg>`'s intrinsic size, from its width/height attributes or its
 * viewBox. Null when no aspect ratio can be determined — the caller then
 * renders at the box size and lets the SVG's own preserveAspectRatio fit it.
 */
export function svgIntrinsicSize(svg: string): { width: number; height: number } | null {
  const root = /<svg\b[^>]*>/i.exec(svg.slice(0, ROOT_TAG_BYTES))?.[0];
  if (!root) return null;

  const width = parseLength(attr(root, "width"));
  const height = parseLength(attr(root, "height"));
  if (width !== null && height !== null) return { width, height };

  const viewBox = attr(root, "viewBox");
  if (viewBox) {
    const parts = viewBox.trim().split(/[\s,]+/).map(Number);
    const w = parts[2];
    const h = parts[3];
    if (parts.length === 4 && Number.isFinite(w) && Number.isFinite(h) && w! > 0 && h! > 0) {
      return { width: w!, height: h! };
    }
  }
  return null;
}

/** Render size in dots: the SVG's aspect fitted inside `box`, never exceeding it. */
export function svgRenderSize(svg: string, box: SvgBox): { width: number; height: number } {
  const maxWidth = Math.max(1, Math.round(box.maxWidth));
  const maxHeight = Math.max(1, Math.round(box.maxHeight));
  const intrinsic = svgIntrinsicSize(svg);
  if (!intrinsic) return { width: maxWidth, height: maxHeight };
  const scale = Math.min(maxWidth / intrinsic.width, maxHeight / intrinsic.height);
  return {
    width: Math.max(1, Math.round(intrinsic.width * scale)),
    height: Math.max(1, Math.round(intrinsic.height * scale)),
  };
}

/** Decode UTF-8 by hand — no TextDecoder, which is not reliably present on Hermes. */
function utf8Decode(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i]!;
    let codePoint: number;
    if (b < 0x80) {
      codePoint = b;
      i += 1;
    } else if (b < 0xe0) {
      codePoint = ((b & 0x1f) << 6) | (bytes[i + 1]! & 0x3f);
      i += 2;
    } else if (b < 0xf0) {
      codePoint = ((b & 0x0f) << 12) | ((bytes[i + 1]! & 0x3f) << 6) | (bytes[i + 2]! & 0x3f);
      i += 3;
    } else {
      codePoint =
        ((b & 0x07) << 18) |
        ((bytes[i + 1]! & 0x3f) << 12) |
        ((bytes[i + 2]! & 0x3f) << 6) |
        (bytes[i + 3]! & 0x3f);
      i += 4;
    }
    if (codePoint > 0xffff) {
      const rest = codePoint - 0x10000;
      out += String.fromCharCode(0xd800 + (rest >> 10), 0xdc00 + (rest & 0x3ff));
    } else {
      out += String.fromCharCode(codePoint);
    }
  }
  return out;
}

export async function readSvgText(source: ImageSource): Promise<string> {
  if (source.base64) return utf8Decode(base64ToBytes(source.base64));

  const { uri } = source;
  if (uri.startsWith("data:")) {
    const comma = uri.indexOf(",");
    if (comma < 0) throw new Error("Malformed SVG data URL");
    const meta = uri.slice(0, comma);
    const payload = uri.slice(comma + 1);
    return meta.includes("base64") ? utf8Decode(base64ToBytes(payload)) : decodeURIComponent(payload);
  }

  // On native mobile (iOS/Android), fetch cannot open local file:// or content:// URIs.
  // Try expo-file-system when available.
  if (uri.startsWith("file:") || uri.startsWith("content:")) {
    try {
      const FileSystem = await import("expo-file-system");
      if (typeof FileSystem.readAsStringAsync === "function") {
        return await FileSystem.readAsStringAsync(uri);
      }
    } catch {
      // Fall through to fetch or secondary retry
    }
  }

  if (typeof fetch === "function") {
    try {
      const response = await fetch(uri);
      if (response.ok) return await response.text();
    } catch {
      // Fall through to file system fallback
    }
  }

  try {
    const FileSystem = await import("expo-file-system");
    if (typeof FileSystem.readAsStringAsync === "function") {
      return await FileSystem.readAsStringAsync(uri);
    }
  } catch {
    // Ignore
  }

  throw new Error("Could not read the SVG markup — the picked asset could not be opened.");
}

/** Rasterize markup to RGBA at an exact dot size. See `./svgNative` for the platform split. */
export async function renderSvg(svg: string, width: number, height: number): Promise<DecodedImage> {
  const { renderSvgToRgba } = await import("./svgNative.js");
  return renderSvgToRgba(svg, width, height);
}
