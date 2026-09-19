import { describe, expect, it } from "vitest";
import { toMonochromeBitmap } from "portakal-lite";
import { bitmapToDescriptor } from "portakal-template";
import { fitWithin, imageToDescriptor } from "../src/image/pick.js";
import { descriptorToPath } from "../src/image/preview.js";

describe("descriptorToPath", () => {
  it("emits one subpath per black run", () => {
    const bitmap = toMonochromeBitmap(Uint8Array.from([0, 0, 0, 0, 255, 255, 255, 255]), 8, 1);
    const result = descriptorToPath(bitmapToDescriptor(bitmap));

    expect(result).toEqual({ path: "M0 0h4v1H0z", width: 8, height: 1 });
  });

  it("returns an empty path for an all-white image", () => {
    const bitmap = toMonochromeBitmap(new Uint8Array(8).fill(255), 8, 1);

    expect(descriptorToPath(bitmapToDescriptor(bitmap)).path).toBe("");
  });

  it("draws a label-sized image without reduction", () => {
    // The default ceiling sits above any realistic preview display, so a 400-dot
    // image — larger than a whole 65mm label cell — comes through at full detail.
    const bitmap = toMonochromeBitmap(new Uint8Array(400 * 400).fill(0), 400, 400);
    const src = bitmapToDescriptor(bitmap);

    expect(descriptorToPath(src).path.split("M").length - 1).toBe(400);
  });

  it("bounds the path cost when the caller supplies a cap", () => {
    // 400×400 solid black → 200×200 display grid → one subpath per row.
    const bitmap = toMonochromeBitmap(new Uint8Array(400 * 400).fill(0), 400, 400);
    const path = descriptorToPath(bitmapToDescriptor(bitmap), 200).path;

    expect(path.split("M").length - 1).toBeLessThanOrEqual(200);
    // Coordinates are still expressed in the bitmap's own dot space.
    expect(path).toContain("M0 0h400");
  });

  it("throws on a malformed descriptor", () => {
    expect(() => descriptorToPath("not-a-bitmap")).toThrow();
  });
});

describe("fitWithin", () => {
  it("fits a landscape image to the box width", () => {
    expect(fitWithin({ uri: "", width: 400, height: 200 }, { maxWidth: 200, maxHeight: 200 })).toEqual({
      width: 200,
      height: 100,
    });
  });

  it("fits a portrait image to the box height", () => {
    expect(fitWithin({ uri: "", width: 200, height: 400 }, { maxWidth: 200, maxHeight: 160 })).toEqual({
      width: 80,
      height: 160,
    });
  });

  it("omits the height when the source dimensions are unknown", () => {
    expect(fitWithin({ uri: "", width: 0, height: 0 }, { maxWidth: 300, maxHeight: 100 })).toEqual({
      width: 300,
    });
  });
});

describe("imageToDescriptor", () => {
  it("converts RGBA pixels to a packed descriptor", () => {
    // Black then white pixel → first bit set → byte 0b10000000 = 128.
    const src = imageToDescriptor({
      uri: "",
      data: Uint8Array.from([0, 0, 0, 255, 255, 255, 255, 255]),
      width: 2,
      height: 1,
    });

    expect(src).toBe("2,1,128");
  });
});
