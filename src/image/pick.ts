/**
 * Image picking for the builder.
 *
 * Turns a picked asset — photo or SVG — into the inline descriptor that an
 * `image` template element stores (`"width,height,byte,..."`), so end users
 * never hand-author a bitmap:
 *
 *   expo-image-picker      → pick a photo or an SVG
 *   (photo) expo-image-manipulator → resize to printer dots, save as PNG
 *   (svg)   renderSvg              → rasterize straight to the target dots
 *   decode / render        → RGBA pixels
 *   toMonochromeBitmap     → threshold/dither to 1-bit
 *   bitmapToDescriptor     → the template `src` string
 *
 * An SVG is not resized: vector art is rendered at its final dot size, which
 * is what keeps edges straight instead of stair-stepped.
 *
 * The Expo modules are optional peers and loaded lazily, so using the builder
 * without images never pulls them in.
 */

import { toMonochromeBitmap, type MonochromeOptions } from "portakal-lite";
import { bitmapToDescriptor } from "portakal-template";
import { decodePngBase64 } from "./decode.js";
import { readSvgText, renderSvg, svgRenderSize } from "./svg.js";

/** Which pipeline an asset goes through: a bitmap to resize, or vector to render. */
export type ImageKind = "raster" | "svg";

export interface RasterizedImage {
  /** Local URI of the resized PNG (for a thumbnail). */
  uri: string;
  /** Decoded RGBA pixels of the resized image. */
  data: Uint8Array;
  width: number;
  height: number;
  /** Defaults to "raster" when absent, so existing callers keep working. */
  kind?: ImageKind;
}

/**
 * A picked asset. SVG assets have no intrinsic pixel dimensions, so their
 * width/height are 0 — the render size comes from the SVG's own viewBox.
 */
export interface ImageSource {
  uri: string;
  width: number;
  height: number;
  /** Defaults to "raster" when absent. */
  kind?: ImageKind;
  /** Inline asset bytes, when the picker provides them (needed to read an SVG). */
  base64?: string;
}

/** The cell box to fit an image into, in printer dots. */
export interface FitBox {
  maxWidth: number;
  maxHeight: number;
}

/** Load an optional Expo module with an actionable error if it isn't installed. */
async function loadExpo<T>(load: () => Promise<T>, name: string): Promise<T> {
  try {
    return await load();
  } catch {
    throw new Error(`Image picking requires "${name}". Install it in your app with: npx expo install ${name}`);
  }
}

let pickerModule: typeof import("expo-image-picker") | null = null;
let documentPickerModule: typeof import("expo-document-picker") | null = null;

/**
 * Warm picker imports. Call once when the picker UI mounts: on web the system
 * dialog must open inside the user gesture, and awaiting a lazy import first
 * would drop that activation.
 */
export async function preloadDocumentPicker(): Promise<void> {
  try {
    documentPickerModule = await import("expo-document-picker");
  } catch {
    // Missing module is reported with a clear message when the user picks.
  }
}

export async function preloadImagePicker(): Promise<void> {
  try {
    documentPickerModule = await import("expo-document-picker");
  } catch {
    // optional
  }
  try {
    pickerModule = await import("expo-image-picker");
  } catch {
    // optional
  }
}

/** Classify a picked asset as vector or bitmap, from its MIME type or filename. */
export function detectKind(asset: {
  mimeType?: string | null;
  fileName?: string | null;
  name?: string | null;
  uri: string;
}): ImageKind {
  const mime = (asset.mimeType ?? "").trim().toLowerCase();
  if (mime === "image/svg+xml" || mime === "image/svg") return "svg";
  const name = (asset.name ?? asset.fileName ?? asset.uri).toLowerCase().split(/[?#]/)[0]!;
  return name.endsWith(".svg") ? "svg" : "raster";
}

/** Inspect intrinsic dimensions of a raster image if react-native Image.getSize is available. */
async function getImageDimensions(uri: string): Promise<{ width: number; height: number } | null> {
  try {
    const { Image } = await import("react-native");
    if (typeof Image?.getSize === "function") {
      return await new Promise((resolve) => {
        Image.getSize(
          uri,
          (width, height) => resolve({ width, height }),
          () => resolve(null),
        );
      });
    }
  } catch {
    // Non-React Native / test environments
  }
  return null;
}

/**
 * Open the system file browser (Files app on iOS, Downloads / Drive on Android,
 * file chooser on web) and return the picked asset, or `null` if cancelled.
 *
 * This allows browsing device folders (e.g. Downloads) to select SVG vector art
 * or image files.
 */
export async function pickDocumentSource(): Promise<ImageSource | null> {
  const picker =
    documentPickerModule ??
    (await loadExpo(() => import("expo-document-picker"), "expo-document-picker"));
  const result = await picker.getDocumentAsync({
    type: ["image/*", "image/svg+xml"],
    copyToCacheDirectory: true,
  });
  if (result.canceled) return null;
  const asset = result.assets?.[0];
  if (!asset) return null;

  const kind = detectKind(asset);
  let width = 0;
  let height = 0;

  if (kind === "raster") {
    const dims = await getImageDimensions(asset.uri);
    if (dims) {
      width = dims.width;
      height = dims.height;
    }
  }

  return {
    uri: asset.uri,
    width: kind === "svg" ? 0 : width,
    height: kind === "svg" ? 0 : height,
    kind,
    base64: (asset as { base64?: string }).base64,
  };
}

/**
 * Open the system photo library and return the picked asset, or `null` if the
 * user cancels.
 */
export async function pickGallerySource(): Promise<ImageSource | null> {
  const picker =
    pickerModule ?? (await loadExpo(() => import("expo-image-picker"), "expo-image-picker"));
  const result = await picker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    quality: 1,
    base64: true,
  });
  if (result.canceled) return null;
  const asset = result.assets?.[0];
  if (!asset) return null;
  const kind = detectKind(asset);
  return {
    uri: asset.uri,
    // Vector art has no pixel dimensions of its own; the viewBox decides.
    width: kind === "svg" ? 0 : asset.width ?? 0,
    height: kind === "svg" ? 0 : asset.height ?? 0,
    kind,
    base64: asset.base64 ?? undefined,
  };
}

/**
 * Open picker and return the picked asset.
 * Defaults to browsing files via `expo-document-picker` so Downloads and SVG files
 * can be browsed on mobile. Pass `{ mode: "gallery" }` for the photo library.
 */
export async function pickImageSource(options: { mode?: "document" | "gallery" } = {}): Promise<ImageSource | null> {
  if (options.mode === "gallery") {
    return pickGallerySource();
  }
  return pickDocumentSource();
}

/** Largest size that fits `box` while preserving the source aspect ratio. */
export function fitWithin(source: ImageSource, box: FitBox): { width: number; height?: number } {
  const maxWidth = Math.max(1, Math.round(box.maxWidth));
  const maxHeight = Math.max(1, Math.round(box.maxHeight));
  if (!(source.width > 0) || !(source.height > 0)) {
    // Unknown aspect: let the manipulator derive the height from the width.
    return { width: maxWidth };
  }
  const scale = Math.min(maxWidth / source.width, maxHeight / source.height);
  return {
    width: Math.max(1, Math.round(source.width * scale)),
    height: Math.max(1, Math.round(source.height * scale)),
  };
}

/**
 * Resize a picked photo to fit `box` (aspect preserved) and decode it to RGBA
 * pixels; or, for an SVG, rasterize it straight to its final dot size. Explicit
 * width AND height are passed whenever the aspect is known: the web backend
 * treats only `undefined` as "derive this", and a `null` height would be used
 * as-is and produce a zero-height canvas.
 */
export async function rasterizeImage(source: ImageSource, box: FitBox): Promise<RasterizedImage> {
  if ((source.kind ?? "raster") === "svg") return rasterizeSvg(source, box);

  const manipulator = await loadExpo(
    () => import("expo-image-manipulator"),
    "expo-image-manipulator",
  );
  const rendered = await manipulator.ImageManipulator.manipulate(source.uri)
    .resize(fitWithin(source, box))
    .renderAsync();
  const saved = await rendered.saveAsync({ format: manipulator.SaveFormat.PNG, base64: true });
  if (!saved.base64) throw new Error("The selected image could not be encoded");

  const decoded = decodePngBase64(saved.base64);
  return {
    uri: saved.uri,
    data: decoded.data,
    width: decoded.width,
    height: decoded.height,
    kind: "raster",
  };
}

/**
 * Render vector art directly at the target dot size. Nothing is scaled
 * afterwards — that is what keeps edges straight rather than stair-stepped, and
 * it means changing the box re-renders the vector instead of resampling pixels.
 */
async function rasterizeSvg(source: ImageSource, box: FitBox): Promise<RasterizedImage> {
  const svg = await readSvgText(source);
  const size = svgRenderSize(svg, { maxWidth: box.maxWidth, maxHeight: box.maxHeight });
  const rendered = await renderSvg(svg, size.width, size.height);
  return {
    uri: source.uri,
    data: rendered.data,
    width: rendered.width,
    height: rendered.height,
    kind: "svg",
  };
}

/**
 * Convert a rasterized image to an inline descriptor.
 *
 * Vector art is two-tone, so the photo-oriented defaults are wrong for it and
 * are overridden here: error diffusion scatters dots along every anti-aliased
 * outline, and contrast stretching would move the midpoint that reconstructs
 * the geometry. An explicit option always wins.
 */
export function imageToDescriptor(
  image: RasterizedImage,
  options: MonochromeOptions = {},
): string {
  const isSvg = (image.kind ?? "raster") === "svg";
  const bitmap = toMonochromeBitmap(image.data, image.width, image.height, {
    ...options,
    dither: options.dither ?? (isSvg ? "threshold" : undefined),
    levels: options.levels ?? !isSvg,
  });
  return bitmapToDescriptor(bitmap);
}
