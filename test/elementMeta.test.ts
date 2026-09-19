import { describe, expect, it } from "vitest";
import { elementSummary } from "../src/components/elementMeta.js";

describe("elementSummary", () => {
  it("describes text-like elements by their content", () => {
    expect(elementSummary({ type: "text", content: "Design No." })).toBe("Text · Design No.");
    expect(elementSummary({ type: "barcode", content: "123456" })).toBe("Barcode · 123456");
    expect(elementSummary({ type: "qrcode", content: "https://x.dev" })).toBe("QR · https://x.dev");
  });

  it("marks empty content instead of rendering blank", () => {
    expect(elementSummary({ type: "text", content: "  " })).toBe("Text · (empty)");
  });

  it("truncates long content to one line", () => {
    const summary = elementSummary({ type: "text", content: "a".repeat(40) });
    expect(summary).toBe(`Text · ${"a".repeat(17)}…`);
  });

  it("describes a line's orientation, defaulting to horizontal", () => {
    expect(elementSummary({ type: "line" })).toBe("Line · horizontal");
    expect(elementSummary({ type: "line", orientation: "vertical" })).toBe("Line · vertical");
  });

  it("recurses into a box's child", () => {
    expect(elementSummary({ type: "box", child: { type: "text", content: "In" } })).toBe("Box · Text · In");
    expect(elementSummary({ type: "box" })).toBe("Box");
  });

  it("shows an image's dot dimensions", () => {
    expect(elementSummary({ type: "image", src: "16,16,255,0" })).toBe("Image · 16×16");
    expect(elementSummary({ type: "image", src: "" })).toBe("Image");
  });

  it("counts a column's items", () => {
    expect(elementSummary({ type: "column", items: [{ heightPercent: 100, element: { type: "space" } }] })).toBe("Column · 1 item");
    expect(
      elementSummary({
        type: "column",
        items: [
          { heightPercent: 50, element: { type: "space" } },
          { heightPercent: 50, element: { type: "space" } },
        ],
      }),
    ).toBe("Column · 2 items");
  });

  it("names space", () => {
    expect(elementSummary({ type: "space" })).toBe("Space");
  });
});
