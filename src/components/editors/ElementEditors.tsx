/**
 * Element editors — one per TemplateElement type. Each receives the element,
 * a patch callback (merges into the element), and the theme.
 */

import { Fragment, useEffect, useRef, useState } from "react";
import { Text, TextInput, TouchableOpacity, View } from "react-native";
import type { DitherAlgorithm } from "portakal-lite";
import type { ColumnItem, TemplateElement } from "portakal-template";
import type { BuilderTheme, VariableSpec } from "../../types.js";
import {
  imageToDescriptor,
  pickDocumentSource,
  pickGallerySource,
  preloadImagePicker,
  rasterizeImage,
  type FitBox,
  type ImageKind,
  type ImageSource,
  type RasterizedImage,
} from "../../image/pick.js";
import { defaultElement } from "../../state/builderReducer.js";
import { insertItem, moveItem, removeItem, setItemHeight } from "../../state/columnItems.js";
import { SlashInput } from "../SlashInput.js";
import { BitmapPreview } from "../ui/BitmapPreview.js";
import { ELEMENT_TYPES, TYPE_META, elementSummary } from "../elementMeta.js";
import { Button, Chip, IconButton, NumberField, Select, TextBtn, Toggle, useThemeStyles } from "../ui/primitives.js";

/** Text-specific partial patch (avoids the union's disjoint fields). */
type TextPatch = Partial<Extract<TemplateElement, { type: "text" }>>;

/** TSC text fonts selectable in the UI. Font "1" is the default; 1 and 3 are recommended. */
const FONT_OPTIONS = [
  { value: "0", label: "0 · Scalable" },
  { value: "1", label: "1 · 8×12 fixed (recommended)" },
  { value: "2", label: "2 · 12×20 fixed" },
  { value: "3", label: "3 · 16×24 fixed (recommended)" },
  { value: "4", label: "4 · 24×32 fixed" },
  { value: "5", label: "5 · 32×48 fixed" },
  { value: "6", label: "6 · 14×19 OCR-B" },
  { value: "7", label: "7 · 21×27 OCR-B" },
  { value: "8", label: "8 · 14×25 OCR-A" },
];

/** Repeat context passed to editors so autocomplete scopes to list items. */
export interface RepeatCtx {
  /** Repeat-list keys, e.g. ["order.items"]. */
  lists: string[];
  /** The row's current repeat list, if any. */
  current?: string;
  /** Set the row's repeat list (auto-set when a list-field is picked). */
  onSetRepeat?: (list: string) => void;
  /** Repeat-list keys whose items are strings (insert "{{this}}"). */
  stringLists?: string[];
}

export function TextElementEditor({
  element,
  onPatch,
  variables,
  theme,
  repeatCtx,
}: {
  element: Extract<TemplateElement, { type: "text" }>;
  onPatch: (p: TextPatch) => void;
  variables: VariableSpec[];
  theme: BuilderTheme;
  repeatCtx?: RepeatCtx;
}) {
  const { spacing } = useThemeStyles(theme);
  return (
    <View>
      <SlashInput
        value={element.content}
        onChangeText={(content) => onPatch({ content })}
        variables={variables}
        theme={theme}
        placeholder='Text. Type "/" to insert a variable'
        repeatLists={repeatCtx?.lists}
        repeat={repeatCtx?.current}
        onSetRepeat={repeatCtx?.onSetRepeat}
        stringLists={repeatCtx?.stringLists}
      />
      <View style={{ flexDirection: "row", marginTop: spacing * 0.6, flexWrap: "wrap" }}>
        {(["left", "center", "right"] as const).map((align) => (
          <Chip
            key={align}
            label={align}
            active={element.align === align}
            onPress={() => onPatch({ align })}
            theme={theme}
          />
        ))}
      </View>
      <Select
        label="Font"
        value={element.font ?? "1"}
        onChange={(font) => onPatch({ font: font as Extract<TemplateElement, { type: "text" }>["font"] })}
        options={FONT_OPTIONS}
        theme={theme}
      />
      <View style={{ marginTop: spacing * 0.4 }}>
        <Toggle label="Reverse" value={!!element.reverse} onChange={(reverse) => onPatch({ reverse })} theme={theme} />
        <Toggle label="Wrap" value={element.wrap !== false} onChange={(wrap) => onPatch({ wrap })} theme={theme} />
      </View>
    </View>
  );
}

const SYMBOLOGIES = ["code128", "code39", "ean13", "upca"] as const;

export function BarCodeElementEditor({
  element,
  onPatch,
  variables,
  theme,
  repeatCtx,
}: {
  element: Extract<TemplateElement, { type: "barcode" }>;
  onPatch: (p: Partial<TemplateElement>) => void;
  variables: VariableSpec[];
  theme: BuilderTheme;
  repeatCtx?: RepeatCtx;
}) {
  const { spacing, c, fs } = useThemeStyles(theme);
  return (
    <View>
      <SlashInput
        value={element.content}
        onChangeText={(content) => onPatch({ content })}
        variables={variables}
        theme={theme}
        multiline={false}
        placeholder="Barcode content"
        repeatLists={repeatCtx?.lists}
        repeat={repeatCtx?.current}
        onSetRepeat={repeatCtx?.onSetRepeat}
        stringLists={repeatCtx?.stringLists}
      />
      <Text style={{ color: c.textMuted, fontSize: fs.small, marginTop: spacing * 0.5 }}>
        Symbology
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: spacing * 0.3 }}>
        {SYMBOLOGIES.map((s) => (
          <Chip
            key={s}
            label={s}
            active={(element.symbology ?? "code128") === s}
            onPress={() => onPatch({ symbology: s })}
            theme={theme}
          />
        ))}
      </View>
      <Text style={{ color: c.textMuted, fontSize: fs.small, marginTop: spacing * 0.5 }}>
        Align
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: spacing * 0.3 }}>
        {(["left", "center", "right"] as const).map((align) => (
          <Chip
            key={align}
            label={align}
            active={(element.align ?? "center") === align}
            onPress={() => onPatch({ align })}
            theme={theme}
          />
        ))}
      </View>
      <View style={{ marginTop: spacing * 0.4 }}>
        <Toggle label="Show readable text" value={element.showText !== false} onChange={(showText) => onPatch({ showText })} theme={theme} />
      </View>
      <Text style={{ color: c.textMuted, fontSize: fs.small, marginTop: spacing * 0.5 }}>
        Render
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: spacing * 0.3 }}>
        {(["native", "raster"] as const).map((render) => (
          <Chip
            key={render}
            label={render}
            active={(element.render ?? "native") === render}
            onPress={() => onPatch({ render })}
            theme={theme}
          />
        ))}
      </View>
      <Text style={{ color: c.textMuted, fontSize: fs.small, marginTop: spacing * 0.2 }}>
        Native uses the printer encoder; raster works on every printer.
      </Text>
    </View>
  );
}

const ECCS = ["L", "M", "Q", "H"] as const;

export function QrCodeElementEditor({
  element,
  onPatch,
  variables,
  theme,
  repeatCtx,
}: {
  element: Extract<TemplateElement, { type: "qrcode" }>;
  onPatch: (p: Partial<TemplateElement>) => void;
  variables: VariableSpec[];
  theme: BuilderTheme;
  repeatCtx?: RepeatCtx;
}) {
  const { spacing, c, fs } = useThemeStyles(theme);
  return (
    <View>
      <SlashInput
        value={element.content}
        onChangeText={(content) => onPatch({ content })}
        variables={variables}
        theme={theme}
        multiline={false}
        placeholder="QR content (URL or text)"
        repeatLists={repeatCtx?.lists}
        repeat={repeatCtx?.current}
        onSetRepeat={repeatCtx?.onSetRepeat}
        stringLists={repeatCtx?.stringLists}
      />
      <Text style={{ color: c.textMuted, fontSize: fs.small, marginTop: spacing * 0.5 }}>
        Error correction
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: spacing * 0.3 }}>
        {ECCS.map((e) => (
          <Chip
            key={e}
            label={e}
            active={(element.ecc ?? "H") === e}
            onPress={() => onPatch({ ecc: e })}
            theme={theme}
          />
        ))}
      </View>
      <View style={{ marginTop: spacing * 0.4 }}>
        <Toggle label="Show readable text" value={!!element.showText} onChange={(showText) => onPatch({ showText })} theme={theme} />
      </View>
      <Text style={{ color: c.textMuted, fontSize: fs.small, marginTop: spacing * 0.5 }}>
        Render
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: spacing * 0.3 }}>
        {(["native", "raster"] as const).map((render) => (
          <Chip
            key={render}
            label={render}
            active={(element.render ?? "native") === render}
            onPress={() => onPatch({ render })}
            theme={theme}
          />
        ))}
      </View>
    </View>
  );
}

export function LineElementEditor({
  element,
  onPatch,
  theme,
}: {
  element: Extract<TemplateElement, { type: "line" }>;
  onPatch: (p: Partial<TemplateElement>) => void;
  theme: BuilderTheme;
}) {
  return (
    <View>
      <NumberField
        label="Thickness"
        value={element.thickness ?? 2}
        min={1}
        max={20}
        onChange={(thickness) => onPatch({ thickness })}
        theme={theme}
      />
      <View style={{ flexDirection: "row", marginTop: 8 }}>
        <Chip label="horizontal" active={element.orientation !== "vertical"} onPress={() => onPatch({ orientation: "horizontal" })} theme={theme} />
        <Chip label="vertical" active={element.orientation === "vertical"} onPress={() => onPatch({ orientation: "vertical" })} theme={theme} />
      </View>
    </View>
  );
}

export function BoxElementEditor({
  element,
  onPatch,
  variables,
  theme,
  repeatCtx,
}: {
  element: Extract<TemplateElement, { type: "box" }>;
  onPatch: (p: Partial<TemplateElement>) => void;
  variables: VariableSpec[];
  theme: BuilderTheme;
  repeatCtx?: RepeatCtx;
}) {
  const { spacing, c, fs } = useThemeStyles(theme);
  return (
    <View>
      <NumberField label="Thickness" value={element.thickness ?? 2} min={1} max={20} onChange={(thickness) => onPatch({ thickness })} theme={theme} />
      <NumberField label="Radius" value={element.radius ?? 0} min={0} max={20} onChange={(radius) => onPatch({ radius })} theme={theme} />
      <Text style={{ color: c.textMuted, fontSize: fs.small, marginTop: spacing * 0.5 }}>
        Inner element
      </Text>
      <View style={{ marginTop: spacing * 0.3 }}>
        {element.child?.type === "text" ? (
          <TextElementEditor
            element={element.child as Extract<TemplateElement, { type: "text" }>}
            onPatch={(p: TextPatch) => {
              const child = element.child as Extract<TemplateElement, { type: "text" }>;
              const next: Extract<TemplateElement, { type: "text" }> = {
                type: "text",
                content: p.content ?? child.content,
                font: p.font ?? child.font,
                fontScale: p.fontScale ?? child.fontScale,
                align: p.align ?? child.align,
                bold: p.bold ?? child.bold,
                reverse: p.reverse ?? child.reverse,
                wrap: p.wrap ?? child.wrap,
              };
              onPatch({ child: next });
            }}
            variables={variables}
            theme={theme}
            repeatCtx={repeatCtx}
          />
        ) : (
          <Text style={{ color: c.textMuted, fontSize: fs.small }}>
            Child element: {element.child?.type ?? "none"}
          </Text>
        )}
      </View>
    </View>
  );
}

/** Default cell size (dots) when the printer spec isn't known. */
const DEFAULT_IMAGE_DOTS = 200;

const DITHER_OPTIONS = [
  { value: "threshold", label: "Threshold" },
  { value: "floyd-steinberg", label: "Floyd–Steinberg" },
  { value: "atkinson", label: "Atkinson" },
  { value: "ordered", label: "Ordered (Bayer)" },
];

/** Settings the editor can re-apply without re-picking the image. */
type ConvertPatch = Partial<{
  dither: DitherAlgorithm;
  threshold: number;
  levels: boolean;
  invert: boolean;
}>;

export function ImageElementEditor({
  element,
  onPatch,
  theme,
  targetWidthDots,
  targetHeightDots,
}: {
  element: Extract<TemplateElement, { type: "image" }>;
  onPatch: (p: Partial<TemplateElement>) => void;
  theme: BuilderTheme;
  /** Cell box in printer dots — the picked image is fitted inside it. */
  targetWidthDots?: number;
  targetHeightDots?: number;
}) {
  const { c, spacing, fs } = useThemeStyles(theme);
  const cellWidth = Math.max(8, Math.round(targetWidthDots ?? DEFAULT_IMAGE_DOTS));
  const cellHeight = Math.max(8, Math.round(targetHeightDots ?? DEFAULT_IMAGE_DOTS));
  const [width, setWidth] = useState(cellWidth);
  const [dither, setDither] = useState<DitherAlgorithm>("floyd-steinberg");
  const [threshold, setThreshold] = useState(128);
  const [levels, setLevels] = useState(true);
  const [invert, setInvert] = useState(false);
  // The picked photo is kept so settings changes can re-render without re-picking.
  const [source, setSource] = useState<ImageSource | null>(null);
  const [raster, setRaster] = useState<RasterizedImage | null>(null);
  // Whether the current source is a photo or vector art — it changes the defaults.
  const [sourceKind, setSourceKind] = useState<ImageKind>("raster");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  // Monotonic request id: a slow resize must never overwrite a newer result.
  const requestId = useRef(0);

  // Warm the optional picker module so the web dialog opens in the user gesture.
  useEffect(() => {
    void preloadImagePicker();
  }, []);

  const box = (maxWidth: number): FitBox => ({ maxWidth, maxHeight: cellHeight });

  /**
   * The conversion settings in effect. Vector art is a two-tone image, so both
   * of the photo-oriented defaults are wrong for it: error diffusion scatters
   * dots along every anti-aliased outline, and contrast stretching would move
   * the midpoint that reconstructs the geometry. Photos keep both defaults.
   */
  const optionsFor = (kind: ImageKind, over: ConvertPatch = {}) => {
    const isSvg = kind === "svg";
    return {
      dither: over.dither ?? (isSvg ? ("threshold" as const) : dither),
      threshold: over.threshold ?? threshold,
      levels: over.levels ?? (isSvg ? false : levels),
      invert: over.invert ?? invert,
    };
  };

  /** Resize + convert the source into the current box, ignoring stale results. */
  const applySource = async (src: ImageSource, fit: FitBox, opts?: ConvertPatch) => {
    const id = ++requestId.current;
    const kind = src.kind ?? "raster";
    setBusy(true);
    setError(null);
    // Keep the controls honest about what an SVG actually uses.
    if (kind === "svg") setDither("threshold");
    try {
      const next = await rasterizeImage(src, fit);
      if (id !== requestId.current) return; // superseded by a newer request
      setRaster(next);
      setSourceKind(next.kind ?? kind);
      onPatch({ src: imageToDescriptor(next, optionsFor(kind, opts)) });
      setError(null);
    } catch (e) {
      if (id === requestId.current) setError(e instanceof Error ? e.message : "Image processing failed");
    } finally {
      if (id === requestId.current) setBusy(false);
    }
  };

  const choose = async (mode: "document" | "gallery" = "document") => {
    if (busy) return;
    setError(null);
    try {
      const src = mode === "gallery" ? await pickGallerySource() : await pickDocumentSource();
      if (!src) return;
      setSource(src);
      await applySource(src, box(width));
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : mode === "gallery"
          ? "Could not open the photo library"
          : "Could not open the file browser",
      );
    }
  };

  const changeWidth = (value: number) => {
    setWidth(value);
    if (source) void applySource(source, box(value));
  };

  /** Re-convert the held pixels without touching the picker. */
  const reprocess = (over: ConvertPatch) => {
    if (!raster) return;
    try {
      onPatch({ src: imageToDescriptor(raster, optionsFor(raster.kind ?? "raster", over)) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not convert the image");
    }
  };

  const size = raster ? `${raster.width}×${raster.height}` : `fits ${width}×${cellHeight}`;

  return (
    <View>
      <Text style={{ color: c.textMuted, fontSize: fs.small, marginBottom: spacing * 0.4 }}>
        Pick an image or an SVG logo — it is fitted to the cell ({cellWidth}×{cellHeight} dots) and
        converted to a 1-bit bitmap. Currently {size} dots.
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: spacing * 0.4 }}>
        <Button
          label={busy ? "Working…" : "Browse files"}
          onPress={() => {
            if (!busy) void choose("document");
          }}
          theme={theme}
          variant="primary"
        />
        <Button
          label="Photo library"
          onPress={() => {
            if (!busy) void choose("gallery");
          }}
          theme={theme}
          variant="default"
        />
      </View>
      {error && (
        <Text style={{ color: c.danger, fontSize: fs.small, marginTop: spacing * 0.2 }}>{error}</Text>
      )}
      <BitmapPreview src={element.src} theme={theme} />
      <NumberField
        label="Max width"
        value={width}
        min={8}
        max={2048}
        suffix="dots"
        onChange={changeWidth}
        theme={theme}
      />
      <Select
        label="Dither"
        value={dither}
        onChange={(value) => {
          const next = value as DitherAlgorithm;
          setDither(next);
          reprocess({ dither: next });
        }}
        options={DITHER_OPTIONS}
        theme={theme}
      />
      <NumberField
        label="Threshold"
        value={threshold}
        min={0}
        max={255}
        onChange={(value) => {
          setThreshold(value);
          reprocess({ threshold: value });
        }}
        theme={theme}
      />
      {sourceKind === "svg" ? (
        <Text style={{ color: c.textMuted, fontSize: fs.small, marginTop: spacing * 0.2 }}>
          Vector art is thresholded at 50% edge coverage, so auto contrast stays off.
        </Text>
      ) : (
        <Toggle
          label="Auto contrast"
          value={levels}
          onChange={(value) => {
            setLevels(value);
            reprocess({ levels: value });
          }}
          theme={theme}
        />
      )}
      <Toggle
        label="Invert"
        value={invert}
        onChange={(value) => {
          setInvert(value);
          reprocess({ invert: value });
        }}
        theme={theme}
      />
      <TextBtn
        label={showAdvanced ? "Hide descriptor" : "Edit descriptor manually"}
        onPress={() => setShowAdvanced((v) => !v)}
        theme={theme}
        tone="muted"
      />
      {showAdvanced && (
        <TextInputStub value={element.src ?? ""} onChangeText={(src) => onPatch({ src })} theme={theme} />
      )}
    </View>
  );
}

/** Minimal themed TextInput used only by ImageElementEditor (avoids SlashInput's variable logic). */
function TextInputStub({
  value,
  onChangeText,
  theme,
}: {
  value: string;
  onChangeText: (v: string) => void;
  theme: BuilderTheme;
}) {
  const { c, spacing, radius } = useThemeStyles(theme);
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      multiline
      placeholder="16,16,255,0,0,..."
      accessibilityLabel="Bitmap descriptor"
      placeholderTextColor={c.textMuted}
      style={{
        color: c.text,
        borderColor: c.border,
        borderWidth: 1,
        borderRadius: radius,
        paddingHorizontal: spacing * 0.8,
        paddingVertical: spacing * 0.6,
        fontSize: 16,
        backgroundColor: c.background,
        minHeight: 56,
      }}
    />
  );
}

/**
 * Editor for a `column` element: several elements stacked inside one cell.
 *
 * Nesting gets confusing fast, so items collapse to a one-line summary, a
 * proportion bar shows the shares at a glance, and the height field is
 * *relative* — the siblings absorb the rest, so the heights always sum to 100
 * and the preview can't be broken by a stray edit. An item may be any element,
 * including another column.
 */
export function ColumnElementEditor({
  element,
  onPatch,
  variables,
  theme,
  repeatCtx,
  targetWidthDots,
  targetHeightDots,
  path,
}: {
  element: Extract<TemplateElement, { type: "column" }>;
  onPatch: (p: Partial<TemplateElement>) => void;
  variables: VariableSpec[];
  theme: BuilderTheme;
  repeatCtx?: RepeatCtx;
  /** Cell box in printer dots — item boxes are the cell scaled by their share. */
  targetWidthDots?: number;
  targetHeightDots?: number;
  /** Breadcrumb of the enclosing row/cell, e.g. "Row 1 · Cell 2". */
  path?: string;
}) {
  const { c, spacing, radius, fs } = useThemeStyles(theme);
  // Accordion: one item's editor open at a time keeps the noise down.
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const items = element.items;
  const depth = path ? path.split(" · ").length - 1 : 0;
  // Heights are the user's to set, so show whether they add up.
  const total = Math.round(items.reduce((acc, item) => acc + item.heightPercent, 0) * 100) / 100;

  const setItems = (next: ColumnItem[]) => onPatch({ items: next } as Partial<TemplateElement>);

  const insertAt = (index: number) => {
    setItems(insertItem(items, index, defaultElement("text")));
    setOpenIndex(index);
  };

  const removeAt = (index: number) => {
    setItems(removeItem(items, index));
    setOpenIndex(null);
  };

  const setItemElement = (index: number, node: TemplateElement) => {
    setItems(items.map((item, i) => (i === index ? { ...item, element: node } : item)));
  };

  return (
    <View>
      {/* Proportion bar — the stack's shape without reading any numbers. */}
      {items.length > 1 && (
        <View
          style={{
            height: 72,
            borderRadius: radius,
            borderWidth: 1,
            borderColor: c.border,
            overflow: "hidden",
            marginBottom: spacing * 0.6,
          }}
        >
          {items.map((item, index) => (
            <TouchableOpacity
              key={index}
              onPress={() => setOpenIndex(index)}
              accessibilityRole="button"
              accessibilityLabel={`Item ${index + 1}: ${TYPE_META[item.element.type]?.label ?? item.element.type} ${item.heightPercent}%`}
              style={{
                flex: item.heightPercent,
                minHeight: 14,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: openIndex === index ? c.primary : c.chipBg,
              }}
            >
              <Text style={{ color: openIndex === index ? "#fff" : c.chipText, fontSize: fs.small, fontWeight: "800" }}>
                {TYPE_META[item.element.type]?.glyph ?? "?"}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {items.map((item, index) => {
        const itemPath = path ? `${path} · Item ${index + 1}` : `Item ${index + 1}`;
        // Item box = the cell box scaled by this item's share of the height.
        const itemHeightDots = targetHeightDots != null
          ? Math.max(8, Math.round((targetHeightDots * item.heightPercent) / 100))
          : undefined;
        return (
          <Fragment key={index}>
            {index > 0 && (
              <View style={{ alignItems: "center", marginBottom: spacing * 0.2 }}>
                <TextBtn label="+ insert" onPress={() => insertAt(index)} theme={theme} tone="muted" />
              </View>
            )}
            <View
              style={{
                backgroundColor: c.background,
                borderColor: c.border,
                borderWidth: 1,
                borderLeftWidth: depth > 0 ? 3 : 1,
                borderLeftColor: depth > 0 ? c.primary : c.border,
                borderRadius: radius,
                marginBottom: spacing * 0.4,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <TouchableOpacity
                  onPress={() => setOpenIndex((cur) => (cur === index ? null : index))}
                  accessibilityRole="button"
                  accessibilityLabel={itemPath}
                  accessibilityState={{ expanded: openIndex === index }}
                  accessibilityHint={openIndex === index ? "Collapses this item" : "Expands this item"}
                  style={{ flex: 1, flexDirection: "row", alignItems: "center", paddingVertical: spacing * 0.6, paddingHorizontal: spacing * 0.7 }}
                >
                  <Text style={{ color: c.primary, fontSize: fs.small, fontWeight: "800", marginRight: spacing * 0.4 }}>
                    {TYPE_META[item.element.type]?.glyph ?? "?"}
                  </Text>
                  <Text style={{ color: c.text, fontSize: fs.small, fontWeight: "700", marginRight: spacing * 0.5 }}>
                    {item.heightPercent}%
                  </Text>
                  <Text style={{ color: c.textMuted, fontSize: fs.small, flexShrink: 1 }} numberOfLines={1}>
                    {elementSummary(item.element)}
                  </Text>
                </TouchableOpacity>
                <View style={{ flexDirection: "row", paddingRight: spacing * 0.3 }}>
                  <IconButton label="↑" accessibilityLabel={`Move item ${index + 1} up`} onPress={() => setItems(moveItem(items, index, index - 1))} theme={theme} disabled={index === 0} />
                  <IconButton label="↓" accessibilityLabel={`Move item ${index + 1} down`} onPress={() => setItems(moveItem(items, index, index + 1))} theme={theme} disabled={index === items.length - 1} />
                  <IconButton label="✕" accessibilityLabel={`Remove item ${index + 1}`} onPress={() => removeAt(index)} theme={theme} variant="danger" disabled={items.length <= 1} />
                </View>
              </View>

              {openIndex === index && (
                <View style={{ paddingHorizontal: spacing * 0.7, paddingBottom: spacing * 0.7 }}>
                  {path && (
                    <Text style={{ color: c.textMuted, fontSize: fs.small, marginBottom: spacing * 0.3 }}>
                      {itemPath}
                    </Text>
                  )}
                  <NumberField
                    label="Height"
                    value={item.heightPercent}
                    min={1}
                    max={100}
                    suffix="%"
                    onChange={(v) => setItems(setItemHeight(items, index, v))}
                    theme={theme}
                  />
                  <Text style={{ color: c.textMuted, fontSize: fs.small, marginTop: spacing * 0.2, marginBottom: spacing * 0.2 }}>
                    Only this item changes — the others keep their heights.
                  </Text>

                  <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: spacing * 0.4 }}>
                    {ELEMENT_TYPES.map((t) => (
                      <Chip
                        key={t}
                        label={TYPE_META[t]?.label ?? t}
                        active={item.element.type === t}
                        onPress={() => setItemElement(index, defaultElement(t))}
                        theme={theme}
                      />
                    ))}
                  </View>

                  <View style={{ marginTop: spacing * 0.6 }}>
                    <ElementEditor
                      element={item.element}
                      onPatch={(p) => setItemElement(index, { ...item.element, ...p } as TemplateElement)}
                      variables={variables}
                      theme={theme}
                      repeatCtx={repeatCtx}
                      targetWidthDots={targetWidthDots}
                      targetHeightDots={itemHeightDots}
                      path={itemPath}
                    />
                  </View>
                </View>
              )}
            </View>
          </Fragment>
        );
      })}

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing * 0.2 }}>
        <TextBtn label="+ Add item" onPress={() => insertAt(items.length)} theme={theme} />
        {items.length > 1 && (
          <Text
            style={{ color: total === 100 ? c.textMuted : c.danger, fontSize: fs.small, fontWeight: "700" }}
            accessibilityLabel={`Total ${total} percent`}
          >
            Total {total}%{total === 100 ? "" : " · must be 100%"}
          </Text>
        )}
      </View>
    </View>
  );
}

/** Dispatch to the editor for an element's type (recurses into column items). */
export function ElementEditor({
  element,
  onPatch,
  variables,
  theme,
  repeatCtx,
  targetWidthDots,
  targetHeightDots,
  path,
}: {
  element: TemplateElement;
  onPatch: (p: Partial<TemplateElement>) => void;
  variables: VariableSpec[];
  theme: BuilderTheme;
  repeatCtx?: RepeatCtx;
  targetWidthDots?: number;
  targetHeightDots?: number;
  /** Breadcrumb of the enclosing row/cell, for the nested editors' labels. */
  path?: string;
}) {
  const { c, fs } = useThemeStyles(theme);
  switch (element.type) {
    case "text":
      return <TextElementEditor element={element} onPatch={onPatch} variables={variables} theme={theme} repeatCtx={repeatCtx} />;
    case "barcode":
      return <BarCodeElementEditor element={element} onPatch={onPatch} variables={variables} theme={theme} repeatCtx={repeatCtx} />;
    case "qrcode":
      return <QrCodeElementEditor element={element} onPatch={onPatch} variables={variables} theme={theme} repeatCtx={repeatCtx} />;
    case "line":
      return <LineElementEditor element={element} onPatch={onPatch} theme={theme} />;
    case "box":
      return <BoxElementEditor element={element} onPatch={onPatch} variables={variables} theme={theme} repeatCtx={repeatCtx} />;
    case "column":
      return (
        <ColumnElementEditor
          element={element}
          onPatch={onPatch}
          variables={variables}
          theme={theme}
          repeatCtx={repeatCtx}
          targetWidthDots={targetWidthDots}
          targetHeightDots={targetHeightDots}
          path={path}
        />
      );
    case "image":
      return <ImageElementEditor element={element} onPatch={onPatch} theme={theme} targetWidthDots={targetWidthDots} targetHeightDots={targetHeightDots} />;
    default:
      return <Text style={{ color: c.textMuted, fontSize: fs.small }}>Empty space</Text>;
  }
}
