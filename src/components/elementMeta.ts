/**
 * Element metadata shared by the row/cell UI and the element editors.
 * Kept separate so the editors can render type pickers (e.g. inside a column
 * item) without importing the row UI back — no import cycle.
 *
 * Deliberately free of React Native imports: these helpers are pure and
 * unit-tested.
 */

import type { TemplateElement } from "portakal-template";

/** Element types offered in the builder's pickers, in display order. */
export const ELEMENT_TYPES = ["text", "barcode", "qrcode", "line", "box", "column", "image", "space"] as const;

/** A readable name + glyph for each element type. */
export const TYPE_META: Record<string, { label: string; glyph: string }> = {
  text: { label: "Text", glyph: "T" },
  barcode: { label: "Barcode", glyph: "▌▌" },
  qrcode: { label: "QR", glyph: "▦" },
  line: { label: "Line", glyph: "—" },
  box: { label: "Box", glyph: "▢" },
  column: { label: "Column", glyph: "⋮" },
  image: { label: "Image", glyph: "🖼" },
  space: { label: "Space", glyph: "·" },
};

/** Shorten a value for a one-line summary. */
function shorten(value: string, max = 18): string {
  const text = value.trim();
  if (text === "") return "(empty)";
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * A one-line description of an element — used by the collapsed cards in the
 * editors so the structure is readable without expanding anything.
 */
export function elementSummary(element: TemplateElement): string {
  const label = TYPE_META[element.type]?.label ?? element.type;
  switch (element.type) {
    case "text":
    case "barcode":
    case "qrcode":
      return `${label} · ${shorten(element.content)}`;
    case "line":
      return `${label} · ${element.orientation ?? "horizontal"}`;
    case "box":
      return element.child ? `${label} · ${elementSummary(element.child)}` : label;
    case "image": {
      const [width, height] = element.src.split(",");
      return width && height ? `${label} · ${width}×${height}` : label;
    }
    case "column": {
      const count = element.items.length;
      return `${label} · ${count} item${count === 1 ? "" : "s"}`;
    }
    case "space":
      return label;
  }
}
