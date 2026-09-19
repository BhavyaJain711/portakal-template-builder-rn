import { describe, expect, it } from "vitest";
import { detectKind, imageToDescriptor } from "../src/image/pick.js";
import { svgIntrinsicSize, svgRenderSize } from "../src/image/svg.js";

/** One-byte-per-pixel greyscale input, which toMonochromeBitmap reads as luminance. */
function grey(values: number[], width: number, height = 1) {
  return { uri: "", data: Uint8Array.from(values), width, height };
}

describe("detectKind", () => {
  it("recognises SVG by MIME type", () => {
    expect(detectKind({ uri: "file:///logo", mimeType: "image/svg+xml" })).toBe("svg");
    expect(detectKind({ uri: "file:///logo", mimeType: "IMAGE/SVG+XML" })).toBe("svg");
  });

  it("recognises SVG by filename or URI, ignoring case and query strings", () => {
    expect(detectKind({ uri: "blob:http://host/abc", fileName: "Logo.SVG" })).toBe("svg");
    expect(detectKind({ uri: "file:///path/to/cache", name: "icon.svg" })).toBe("svg");
    expect(detectKind({ uri: "blob:http://host/logo.svg?v=2" })).toBe("svg");
  });

  it("treats everything else as a raster image", () => {
    expect(detectKind({ uri: "blob:http://host/a.png", mimeType: "image/png" })).toBe("raster");
    expect(detectKind({ uri: "file:///photo.jpeg" })).toBe("raster");
  });
});

describe("svgIntrinsicSize", () => {
  it("reads explicit width and height", () => {
    expect(svgIntrinsicSize('<svg width="100" height="50"></svg>')).toEqual({ width: 100, height: 50 });
  });

  it("strips a pixel unit", () => {
    expect(svgIntrinsicSize('<svg width="100px" height="50px"></svg>')).toEqual({ width: 100, height: 50 });
  });

  it("falls back to the viewBox", () => {
    expect(svgIntrinsicSize('<svg viewBox="0 0 290 500"></svg>')).toEqual({ width: 290, height: 500 });
    expect(svgIntrinsicSize("<svg viewBox='0 0 12 6'></svg>")).toEqual({ width: 12, height: 6 });
  });

  it("ignores relative widths and uses the viewBox aspect", () => {
    expect(svgIntrinsicSize('<svg width="100%" height="50%"></svg>')).toBeNull();
    expect(svgIntrinsicSize('<svg width="100%" viewBox="0 0 20 10"></svg>')).toEqual({ width: 20, height: 10 });
  });

  it("returns null when there is no root element or no usable size", () => {
    expect(svgIntrinsicSize("not an svg")).toBeNull();
    expect(svgIntrinsicSize("<svg></svg>")).toBeNull();
  });

  it("copes with a leading XML declaration", () => {
    expect(svgIntrinsicSize('<?xml version="1.0"?><svg viewBox="0 0 8 4"></svg>')).toEqual({
      width: 8,
      height: 4,
    });
  });
});

describe("svgRenderSize", () => {
  it("fits a landscape SVG to the box width", () => {
    const svg = '<svg viewBox="0 0 200 100"></svg>';

    expect(svgRenderSize(svg, { maxWidth: 100, maxHeight: 100 })).toEqual({ width: 100, height: 50 });
  });

  it("fits a portrait SVG to the box height", () => {
    const svg = '<svg viewBox="0 0 100 400"></svg>';

    expect(svgRenderSize(svg, { maxWidth: 200, maxHeight: 200 })).toEqual({ width: 50, height: 200 });
  });

  it("renders at the box size when the aspect is unknown, letting preserveAspectRatio fit it", () => {
    expect(svgRenderSize("<svg></svg>", { maxWidth: 120, maxHeight: 80 })).toEqual({
      width: 120,
      height: 80,
    });
  });
});

describe("imageToDescriptor", () => {
  it("converts a raster image with auto contrast on by default", () => {
    // A flat 140–170 ramp stretches to 0–255, so the lower half turns black.
    expect(imageToDescriptor(grey([140, 150, 160, 170], 4))).toBe("4,1,192");
  });

  it("leaves vector art unstretched, so the 0.5 threshold keeps its meaning", () => {
    // Same pixels as an SVG: nothing is below the midpoint, so nothing is inked.
    expect(imageToDescriptor({ ...grey([140, 150, 160, 170], 4), kind: "svg" as const })).toBe(
      "4,1,0",
    );
  });

  it("thresholds vector art instead of error-diffusing it", () => {
    // A flat 50% grey is the worst case for error diffusion: it invents a
    // checkerboard. Thresholding leaves it clean.
    const flatMid = { ...grey(new Array(64).fill(128), 8, 8), kind: "svg" as const };

    expect(imageToDescriptor(flatMid)).toBe("8,8,0,0,0,0,0,0,0,0");
    // An explicit choice is still honoured.
    expect(imageToDescriptor(flatMid, { dither: "floyd-steinberg" })).not.toBe(
      "8,8,0,0,0,0,0,0,0,0",
    );
  });

  it("still honours an explicit auto-contrast choice", () => {
    const svg = { ...grey([140, 150, 160, 170], 4), kind: "svg" as const };

    expect(imageToDescriptor(svg, { levels: true })).toBe("4,1,192");
  });
});
