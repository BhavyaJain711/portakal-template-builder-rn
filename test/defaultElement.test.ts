import { describe, expect, it } from "vitest";
import { compileTemplate, parseBitmap } from "portakal-template";
import type { TemplateSchema } from "portakal-template";
import { defaultElement } from "../src/state/builderReducer.js";

const spec = { width: 65, height: 40, unit: "mm" as const, dpi: 203 };

describe("defaultElement", () => {
  it("produces a complete element for every selectable type", () => {
    for (const type of ["text", "barcode", "qrcode", "line", "box", "column", "image", "space"]) {
      expect(defaultElement(type).type).toBe(type);
    }
  });

  it("gives a column complete items that sum to 100", () => {
    const element = defaultElement("column");
    if (element.type !== "column") throw new Error("expected a column element");

    expect(element.items.length).toBeGreaterThan(0);
    const sum = element.items.reduce((acc, item) => acc + item.heightPercent, 0);
    expect(sum).toBeCloseTo(100, 5);
    for (const item of element.items) {
      expect(item.element.type).toBeTruthy();
    }
  });

  it("compiles every default element without throwing", () => {
    // The builder only ever writes complete elements, so each default must be
    // valid input to the compiler (no partials that blow up the preview).
    for (const type of ["text", "barcode", "qrcode", "line", "box", "column", "image", "space"]) {
      const schema: TemplateSchema = {
        rows: [{ heightPercent: 100, cells: [{ widthPercent: 100, element: defaultElement(type) }] }],
      };
      expect(() => compileTemplate(schema, {}, { spec }), `default "${type}" should compile`).not.toThrow();
    }
  });

  it("produces a parseable image descriptor (valid before picking)", () => {
    const element = defaultElement("image");
    if (element.type !== "image") throw new Error("expected an image element");

    const bitmap = parseBitmap(element.src);

    expect(bitmap).toMatchObject({ width: 16, height: 16, bytesPerRow: 2 });
    expect(bitmap.data).toHaveLength(32);
  });
});
