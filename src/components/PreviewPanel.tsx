/**
 * PreviewPanel — debounced live preview of the template compiled against the
 * printer spec, rendered with react-native-svg's SvgXml (the exact SVG string
 * from compileTemplate, so preview and printed output share the same resolved
 * layout). Shows validation errors and an optional compiled TSC/ZPL view.
 *
 * The compiled TSC result is binary (a BITMAP payload is raw pixels), so the
 * code view renders `tscText` — the display form — never the bytes themselves.
 * This component only produces the result; connecting to a printer is the
 * host app's job.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Platform, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { compileTemplate } from "portakal-template";
import type { PrintSpec, TemplateSchema } from "portakal-template";
import type { BuilderTheme } from "../types.js";
import { useThemeStyles, Chip } from "./ui/primitives.js";

const DEBOUNCE_MS = 200;

export function PreviewPanel({
  schema,
  spec,
  sampleData,
  validation,
  theme,
  showCode,
  showValidation = true,
  manualPreview = false,
  onPreview,
}: {
  schema: TemplateSchema;
  spec: PrintSpec;
  sampleData: Record<string, unknown>;
  validation: { valid: boolean; errors: { path: string; message: string }[] };
  theme: BuilderTheme;
  showCode?: boolean;
  showValidation?: boolean;
  manualPreview?: boolean;
  onPreview?: (result: {
    tsc: Uint8Array;
    tscText: string;
    zpl: string;
    escpos: Uint8Array;
    escposText: string;
    escposEscape: string;
    svg: string;
    svgEscpos: string;
  }) => void;
}) {
  const { c, spacing, radius, fs } = useThemeStyles(theme);
  const [compiled, setCompiled] = useState<{
    tsc: Uint8Array;
    tscText: string;
    zpl: string;
    escpos: Uint8Array;
    escposText: string;
    escposEscape: string;
    svg: string;
    svgEscpos: string;
  } | null>(null);
  const [compileError, setCompileError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [showCodePanel, setShowCodePanel] = useState(false);
  // Which dialect's preview is shown: the label (TSC) or the receipt (ESC/POS).
  const [previewMode, setPreviewMode] = useState<"label" | "receipt">("label");
  // ESC/POS code view: human-readable tokens, or the exact escaped byte string.
  const [escposView, setEscposView] = useState<"display" | "escaped">("escaped");
  const [previewFontReady, setPreviewFontReady] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load the bundled Roboto Condensed Bold so preview glyphs use the same
  // metrics as the compiler's advance table (web via @font-face, native via
  // expo-font). A remount after loading makes sure the SVG picks it up.
  useEffect(() => {
    let alive = true;
    async function loadPreviewFont() {
      try {
        // Load the font asset lazily so importing this component in a
        // non-bundler environment never tries to parse a TTF as JS.
        const { previewFontAsset } = await import("../fontAsset.js");
        if (Platform.OS === "web") {
          if (typeof document !== "undefined") {
            if (!document.getElementById("portakal-preview-font")) {
              const style = document.createElement("style");
              style.id = "portakal-preview-font";
              style.textContent = `@font-face{font-family:'Roboto Condensed';src:url("${String(previewFontAsset)}") format("truetype");font-weight:700;font-style:normal;font-display:block;}`;
              document.head.appendChild(style);
            }
            const fonts = document.fonts;
            if (fonts) await fonts.load('700 16px "Roboto Condensed"');
          }
        } else {
          const expoFont = await import("expo-font");
          await expoFont.loadAsync({ "Roboto Condensed": previewFontAsset });
        }
      } catch (err) {
        console.warn("PreviewPanel preview font load failed:", err);
      } finally {
        if (alive) setPreviewFontReady(true);
      }
    }
    void loadPreviewFont();
    return () => {
      alive = false;
    };
  }, []);

  const renderPreview = () => {
    try {
      const result = compileTemplate(schema, sampleData, { spec });
      setCompiled({
        tsc: result.tsc,
        tscText: result.tscText,
        zpl: result.zpl,
        escpos: result.escpos,
        escposText: result.escposText,
        escposEscape: result.escposEscape,
        svg: result.svg,
        svgEscpos: result.svgEscpos,
      });
      onPreview?.({
        tsc: result.tsc,
        tscText: result.tscText,
        zpl: result.zpl,
        escpos: result.escpos,
        escposText: result.escposText,
        escposEscape: result.escposEscape,
        svg: result.svg,
        svgEscpos: result.svgEscpos,
      });
      setCompileError(null);
      setStale(false);
    } catch (err) {
      console.warn("PreviewPanel compileTemplate error:", err);
      setCompiled(null);
      setCompileError(err instanceof Error ? err.message : "Compilation failed");
      setStale(false);
    }
  };

  // Live mode: debounce-compile on every change.
  useEffect(() => {
    if (manualPreview) return; // manual mode compiles on button press
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(renderPreview, DEBOUNCE_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schema, spec, sampleData, manualPreview]);

  // Manual mode: mark the preview stale as soon as inputs change.
  useEffect(() => {
    if (manualPreview) setStale(true);
  }, [schema, spec, sampleData, manualPreview]);

  const needsCompile = manualPreview && (compiled === null || stale);

  const activeSvg = previewMode === "receipt" ? compiled?.svgEscpos : compiled?.svg;

  // Compute aspect ratio from SVG viewBox or printer spec to give the preview container
  // deterministic layout bounds, preventing infinite layout loops on mobile inside ScrollView.
  const aspectRatio = useMemo(() => {
    if (activeSvg) {
      const match = activeSvg.match(/viewBox=["']\d+\s+\d+\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)["']/);
      if (match && match[1] && match[2]) {
        const w = parseFloat(match[1]);
        const h = parseFloat(match[2]);
        if (w > 0 && h > 0) return w / h;
      }
    }
    if (spec.width && spec.height && spec.height > 0) {
      return spec.width / spec.height;
    }
    return 1.5;
  }, [activeSvg, spec.width, spec.height]);

  return (
    <View style={{ backgroundColor: c.surface, borderRadius: radius, padding: spacing, marginBottom: spacing, borderWidth: 1, borderColor: c.border }}>
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: spacing * 0.6 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: compiled ? c.success : c.danger, marginRight: spacing * 0.5 }} />
        <Text style={{ color: c.textMuted, fontSize: fs.small, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.6 }}>
          Preview
        </Text>
        <Text style={{ color: compiled ? c.success : c.danger, fontSize: fs.small, fontWeight: "700", marginLeft: spacing * 0.4 }}>
          {compiled ? "Live" : "Unavailable"}
        </Text>
      </View>

      {showValidation && validation.errors.length > 0 && (
        <View style={{ backgroundColor: c.danger, borderRadius: radius, padding: spacing * 0.7, marginBottom: spacing * 0.6 }}>
          <Text style={{ color: "#fff", fontSize: fs.small, fontWeight: "700" }}>
            {validation.errors.length} issue{validation.errors.length > 1 ? "s" : ""}. Fix before printing.
          </Text>
          {validation.errors.slice(0, 3).map((e, i) => (
            <Text key={i} style={{ color: "#fff", fontSize: fs.small, marginTop: spacing * 0.2, opacity: 0.9 }}>
              · {e.message}
            </Text>
          ))}
        </View>
      )}

      {manualPreview && stale && (
        <View style={{ backgroundColor: c.textMuted, borderRadius: radius, padding: spacing * 0.7, marginBottom: spacing * 0.6, opacity: 0.9 }}>
          <Text style={{ color: "#fff", fontSize: fs.small, fontWeight: "700" }}>
            Preview is outdated. Press "Update preview".
          </Text>
        </View>
      )}

      <View
        style={{
          backgroundColor: c.previewBackground,
          borderRadius: radius,
          padding: spacing,
          alignItems: "center",
          justifyContent: "center",
          width: "100%",
          aspectRatio,
          maxHeight: 320,
          alignSelf: "center",
          overflow: "hidden",
        }}
      >
        {compiled ? (
          <SvgXml
            key={previewFontReady ? "preview-font-ready" : "preview-font-loading"}
            xml={activeSvg ?? compiled.svg}
            width="100%"
            height="100%"
          />
        ) : (
          <View style={{ alignItems: "center", paddingHorizontal: spacing }}>
            <Text style={{ color: c.textMuted, fontSize: fs.body, textAlign: "center" }}>
              Preview not available
            </Text>
            {compileError && (
              <Text style={{ color: c.danger, fontSize: fs.small, textAlign: "center", marginTop: spacing * 0.3 }}>
                {compileError}
              </Text>
            )}
          </View>
        )}
      </View>

      {compiled && (
        <View style={{ flexDirection: "row", marginTop: spacing * 0.6, justifyContent: "center" }}>
          {(["label", "receipt"] as const).map((mode) => (
            <Chip
              key={mode}
              label={mode === "label" ? "Label (TSC)" : "Receipt (ESC/POS)"}
              active={previewMode === mode}
              onPress={() => setPreviewMode(mode)}
              theme={theme}
            />
          ))}
        </View>
      )}

      {manualPreview && (
        <TouchableOpacity
          onPress={renderPreview}
          disabled={!needsCompile}
          style={{
            marginTop: spacing * 0.6,
            backgroundColor: needsCompile ? c.primary : c.chipBg,
            borderRadius: radius,
            paddingVertical: spacing * 0.5,
            alignItems: "center",
          }}
        >
          <Text style={{ color: needsCompile ? "#fff" : c.chipText, fontSize: fs.small, fontWeight: "800" }}>
            Update preview
          </Text>
        </TouchableOpacity>
      )}

      {showCode && (
        <>
          <TouchableOpacity onPress={() => setShowCodePanel((v) => !v)} style={{ marginTop: spacing * 0.8 }}>
            <Text style={{ color: c.primary, fontSize: fs.small, fontWeight: "700" }}>
              {showCodePanel ? "Hide" : "Show"} compiled TSC / ZPL / ESC-POS
            </Text>
          </TouchableOpacity>
          {showCodePanel && compiled && (
            <ScrollView nestedScrollEnabled style={{ maxHeight: 220, marginTop: spacing * 0.6, backgroundColor: c.background, borderRadius: radius, padding: spacing * 0.7 }}>
              <Text style={{ color: c.textMuted, fontSize: fs.small, fontWeight: "700" }}>TSC / TSPL2</Text>
              <Text selectable style={{ color: c.text, fontSize: fs.small, fontFamily: "monospace" }}>{compiled.tscText}</Text>
              <View style={{ height: spacing }} />
              <Text style={{ color: c.textMuted, fontSize: fs.small, fontWeight: "700" }}>ZPL II</Text>
              <Text selectable style={{ color: c.text, fontSize: fs.small, fontFamily: "monospace" }}>{compiled.zpl}</Text>
              <View style={{ height: spacing }} />
              <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap" }}>
                <Text style={{ color: c.textMuted, fontSize: fs.small, fontWeight: "700", marginRight: spacing * 0.5 }}>
                  ESC/POS
                </Text>
                <Chip
                  label="display"
                  active={escposView === "display"}
                  onPress={() => setEscposView("display")}
                  theme={theme}
                />
                <Chip
                  label="escaped"
                  active={escposView === "escaped"}
                  onPress={() => setEscposView("escaped")}
                  theme={theme}
                />
              </View>
              {escposView === "display" ? (
                <Text selectable style={{ color: c.text, fontSize: fs.small, fontFamily: "monospace" }}>{compiled.escposText}</Text>
              ) : (
                <>
                  <Text selectable style={{ color: c.text, fontSize: fs.small, fontFamily: "monospace" }}>
                    {compiled.escposEscape}
                  </Text>
                  <Text style={{ color: c.textMuted, fontSize: fs.small, marginTop: spacing * 0.4 }}>
                    Exact bytes. Reproduce with: printf '%b' '&lt;paste&gt;' &gt; receipt.bin
                  </Text>
                </>
              )}
            </ScrollView>
          )}
        </>
      )}
    </View>
  );
}
