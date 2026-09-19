/**
 * Pure operations on a `column` element's items. Kept out of the React layer so
 * the percentage maths is unit-tested, the same way the row/cell logic is.
 *
 * Structural changes (insert/remove) rebalance the rest so the total stays 100,
 * exactly like adding or removing a row's cells. Editing one item's height does
 * NOT touch its siblings — the user keeps direct control of each percentage.
 */

import type { ColumnItem, TemplateElement } from "portakal-template";

/** Smallest share an item may take (the compiler requires a positive height). */
const MIN_PERCENT = 0.01;

/** Round to 2 decimals, matching how percentages are stored elsewhere. */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/** Index of the largest height, used to absorb rounding drift. */
function largestIndex(items: ColumnItem[]): number {
  let largest = 0;
  for (let i = 1; i < items.length; i++) {
    if (items[i]!.heightPercent > items[largest]!.heightPercent) largest = i;
  }
  return largest;
}

/** Nudge one item so the set sums to exactly 100. */
function fixRounding(items: ColumnItem[]): ColumnItem[] {
  if (items.length === 0) return items;
  const sum = items.reduce((acc, item) => acc + item.heightPercent, 0);
  const drift = round2(100 - sum);
  if (drift === 0) return items;
  const out = items.map((item) => ({ ...item }));
  const at = largestIndex(out);
  out[at] = { ...out[at]!, heightPercent: round2(out[at]!.heightPercent + drift) };
  return out;
}

/** Scale item heights so they sum to exactly 100. */
export function rebalanceItems(items: ColumnItem[]): ColumnItem[] {
  if (items.length === 0) return items;
  const total = items.reduce((acc, item) => acc + item.heightPercent, 0);
  if (total <= 0) {
    const even = round2(100 / items.length);
    return fixRounding(items.map((item) => ({ ...item, heightPercent: even })));
  }
  const scaled = items.map((item) => ({ ...item, heightPercent: round2((item.heightPercent / total) * 100) }));
  return fixRounding(scaled);
}

/**
 * Set one item's height. Deliberately leaves the siblings alone — editing a
 * height must not move anything else, so the user keeps direct control and the
 * total is theirs to manage (the editor shows it).
 */
export function setItemHeight(items: ColumnItem[], index: number, heightPercent: number): ColumnItem[] {
  if (index < 0 || index >= items.length) return items;
  const clamped = clamp(round2(heightPercent), MIN_PERCENT, 100);
  return items.map((item, i) => (i === index ? { ...item, heightPercent: clamped } : item));
}

/** Insert a new item at `index` (clamped), keeping the heights summing to 100. */
export function insertItem(items: ColumnItem[], index: number, element: TemplateElement): ColumnItem[] {
  const at = clamp(index, 0, items.length);
  const next = items.map((item) => ({ ...item }));
  next.splice(at, 0, { heightPercent: round2(100 / (items.length + 1)), element });
  return rebalanceItems(next);
}

/** Remove an item (never the last one) and rebalance the rest. */
export function removeItem(items: ColumnItem[], index: number): ColumnItem[] {
  if (items.length <= 1) return items; // a column must keep at least one item
  if (index < 0 || index >= items.length) return items;
  return rebalanceItems(items.filter((_, i) => i !== index).map((item) => ({ ...item })));
}

/** Move an item to another position. Order changes, heights do not. */
export function moveItem(items: ColumnItem[], from: number, to: number): ColumnItem[] {
  if (from === to || from < 0 || from >= items.length || to < 0 || to >= items.length) return items;
  const next = items.map((item) => ({ ...item }));
  const [moved] = next.splice(from, 1);
  if (!moved) return items;
  next.splice(to, 0, moved);
  return next;
}
