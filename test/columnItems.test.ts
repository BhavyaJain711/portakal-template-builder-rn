import { describe, expect, it } from "vitest";
import type { ColumnItem } from "portakal-template";
import {
  insertItem,
  moveItem,
  rebalanceItems,
  removeItem,
  setItemHeight,
} from "../src/state/columnItems.js";

const items = (...heights: number[]): ColumnItem[] =>
  heights.map((heightPercent) => ({ heightPercent, element: { type: "text", content: "x" } }));

const heights = (list: ColumnItem[]): number[] => list.map((i) => i.heightPercent);
const total = (list: ColumnItem[]): number => list.reduce((acc, i) => acc + i.heightPercent, 0);

describe("rebalanceItems", () => {
  it("scales heights to exactly 100", () => {
    expect(heights(rebalanceItems(items(10, 10)))).toEqual([50, 50]);
    expect(total(rebalanceItems(items(1, 1, 1)))).toBe(100);
  });

  it("splits evenly when the heights carry no weight", () => {
    expect(heights(rebalanceItems(items(0, 0, 0, 0)))).toEqual([25, 25, 25, 25]);
  });

  it("leaves an empty list alone", () => {
    expect(rebalanceItems([])).toEqual([]);
  });
});

describe("setItemHeight", () => {
  it("changes only the item it targets — siblings are left alone", () => {
    expect(heights(setItemHeight(items(40, 30, 30), 0, 60))).toEqual([60, 30, 30]);
    expect(heights(setItemHeight(items(40, 30, 30), 1, 10))).toEqual([40, 10, 30]);
  });

  it("clamps into (0, 100]", () => {
    expect(heights(setItemHeight(items(50, 50), 0, 250))).toEqual([100, 50]);
    expect(heights(setItemHeight(items(50, 50), 0, 0))).toEqual([0.01, 50]);
  });

  it("rounds to 2 decimals", () => {
    expect(heights(setItemHeight(items(50, 50), 1, 33.333))).toEqual([50, 33.33]);
  });

  it("ignores an out-of-range index", () => {
    const before = items(50, 50);
    expect(setItemHeight(before, 5, 20)).toBe(before);
    expect(setItemHeight(before, -1, 20)).toBe(before);
  });
});

describe("insertItem", () => {
  it("inserts at the index and keeps the total at 100", () => {
    const next = insertItem(items(50, 50), 1, { type: "barcode", content: "123" });
    expect(next).toHaveLength(3);
    expect(total(next)).toBe(100);
    expect(next[1]!.element.type).toBe("barcode");
  });

  it("clamps the index to the list bounds", () => {
    const next = insertItem(items(100), 9, { type: "text", content: "x" });
    expect(next[1]!.element.type).toBe("text");
    expect(total(next)).toBe(100);
  });
});

describe("removeItem", () => {
  it("removes the item and rebalances the rest", () => {
    const next = removeItem(items(37.5, 25, 37.5), 1);
    expect(heights(next)).toEqual([50, 50]);
  });

  it("keeps at least one item", () => {
    const only = items(100);
    expect(removeItem(only, 0)).toBe(only);
  });
});

describe("moveItem", () => {
  it("reorders without touching the heights", () => {
    expect(heights(moveItem(items(40, 30, 30), 0, 2))).toEqual([30, 30, 40]);
  });

  it("is a no-op for an invalid move", () => {
    const before = items(40, 60);
    expect(moveItem(before, 0, 0)).toBe(before);
    expect(moveItem(before, 0, 5)).toBe(before);
  });
});
