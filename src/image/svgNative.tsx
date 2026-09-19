/**
 * The one genuinely platform-specific step in SVG import: markup → RGBA pixels.
 *
 *  - web:    the browser's own SVG renderer, drawn into a <canvas>. No
 *            dependencies and the best fidelity available; a self-contained
 *            blob URL does not taint the canvas, so getImageData() is safe.
 *  - native: react-native-svg rendered into a hidden view and captured to a
 *            PNG by react-native-view-shot, then decoded through the same PNG
 *            path the photo picker already uses.
 *
 * Swapping renderers (Skia, a WebView canvas, resvg-wasm) means changing only
 * this file — nothing downstream knows how the pixels were produced.
 */

import { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { captureRef } from "react-native-view-shot";
import type { DecodedImage } from "./decode.js";
import { decodePngBase64 } from "./decode.js";

type CaptureFn = (svg: string, width: number, height: number) => Promise<DecodedImage>;

let captureImpl: CaptureFn | null = null;

function registerSvgCapture(impl: CaptureFn | null): void {
  captureImpl = impl;
}

/** Web: draw the SVG into a canvas and read the pixels back. */
async function renderOnWeb(svg: string, width: number, height: number): Promise<DecodedImage> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not create a 2D canvas context for the SVG");
    ctx.drawImage(image, 0, 0, width, height);

    const { data } = ctx.getImageData(0, 0, width, height);
    return { data: Uint8Array.from(data), width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Native: hand the work to the mounted <SvgCaptureHost />. */
async function renderOnNative(svg: string, width: number, height: number): Promise<DecodedImage> {
  if (!captureImpl) {
    throw new Error(
      "SVG rendering on native needs <SvgCaptureHost /> mounted. <TemplateBuilder /> includes it; " +
        "add it yourself if you use the image helpers directly.",
    );
  }
  return captureImpl(svg, width, height);
}

/** Rasterize markup to RGBA at an exact dot size. */
export async function renderSvgToRgba(
  svg: string,
  width: number,
  height: number,
): Promise<DecodedImage> {
  return Platform.OS === "web" ? renderOnWeb(svg, width, height) : renderOnNative(svg, width, height);
}

interface CaptureJob {
  id: number;
  svg: string;
  width: number;
  height: number;
  resolve: (image: DecodedImage) => void;
  reject: (error: Error) => void;
}

let nextJobId = 1;

/**
 * Hidden host that renders one SVG at a time and captures it. Mounted once by
 * <TemplateBuilder />; the native renderer drives it via `registerSvgCapture`.
 * It sits off-screen rather than at opacity 0 so the native view still paints.
 */
export function SvgCaptureHost() {
  const [job, setJob] = useState<CaptureJob | null>(null);
  const viewRef = useRef<View>(null);
  // Which job's subtree has reported layout, and who is waiting on it.
  const laidOutId = useRef<number | null>(null);
  const layoutWaiter = useRef<{ id: number; resolve: () => void } | null>(null);

  useEffect(() => {
    registerSvgCapture(
      (svg, width, height) =>
        new Promise<DecodedImage>((resolve, reject) => {
          setJob({ id: nextJobId++, svg, width, height, resolve, reject });
        }),
    );
    return () => registerSvgCapture(null);
  }, []);

  const handleLayout = (id: number) => {
    laidOutId.current = id;
    const waiter = layoutWaiter.current;
    if (waiter?.id === id) {
      layoutWaiter.current = null;
      waiter.resolve();
    }
  };

  useEffect(() => {
    if (!job) return;
    let cancelled = false;

    const run = async () => {
      const captured = job;
      try {
        // onLayout is the reliable signal that the freshly mounted subtree has
        // painted. React flushes passive effects asynchronously, so it may
        // already have fired by now — hence the check before waiting.
        if (laidOutId.current !== captured.id) {
          await new Promise<void>((resolve) => {
            layoutWaiter.current = { id: captured.id, resolve };
          });
        }
        const view = viewRef.current;
        if (!view) throw new Error("The SVG capture view was not mounted");
        // Pin the capture to the requested dot size: without this the snapshot
        // comes back at the view's size × device pixel ratio, which would make
        // the bitmap several times too large for the label cell.
        const base64 = await captureRef(view, {
          format: "png",
          result: "base64",
          width: captured.width,
          height: captured.height,
        });
        if (!cancelled) captured.resolve(decodePngBase64(base64));
      } catch (error) {
        if (!cancelled) captured.reject(error instanceof Error ? error : new Error(String(error)));
      } finally {
        if (!cancelled) setJob(null);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [job]);

  return (
    <View pointerEvents="none" style={styles.host} collapsable={false}>
      {job && (
        <View
          key={job.id}
          ref={viewRef}
          onLayout={() => handleLayout(job.id)}
          collapsable={false}
          // White, so transparent SVG regions read as unmarked paper once the
          // RGBA goes through the same over-white compositing as a photo.
          style={{ width: job.width, height: job.height, backgroundColor: "#fff" }}
        >
          <SvgXml xml={job.svg} width={job.width} height={job.height} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: "absolute", left: -10000, top: 0 },
});
