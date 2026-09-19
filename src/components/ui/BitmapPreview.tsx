/**
 * A monochrome thumbnail for an image element. Renders the descriptor's 1-bit
 * pixels through react-native-svg so the preview reflects exactly what will
 * print (the same bits the compiler emits), at any zoom.
 */

import { useMemo, useState } from "react";
import { PixelRatio, Text, View, type LayoutChangeEvent } from "react-native";
import { Path, Svg } from "react-native-svg";
import type { BuilderTheme } from "../../types.js";
import { descriptorToPath } from "../../image/preview.js";
import { useThemeStyles } from "./primitives.js";

export function BitmapPreview({
  src,
  theme,
  height = 120,
}: {
  src?: string;
  theme: BuilderTheme;
  height?: number;
}) {
  const { c, spacing, radius, fs } = useThemeStyles(theme);
  const [box, setBox] = useState({ width: 0, height: 0 });

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height: measured } = event.nativeEvent.layout;
    setBox((prev) => (prev.width === width && prev.height === measured ? prev : { width, height: measured }));
  };

  const bitmap = useMemo(() => {
    if (!src) return null;
    try {
      // Decimate to the resolution this preview is actually drawn at (in device
      // pixels), not the library's fixed 200-dot ceiling. With the ceiling, a
      // large logo is reduced back down to the same coarse image as a small one,
      // so making it bigger appears to change nothing on screen.
      const display = Math.max(box.width, box.height) * PixelRatio.get();
      return descriptorToPath(src, display > 0 ? Math.ceil(display) : undefined);
    } catch {
      return null;
    }
  }, [src, box.width, box.height]);

  return (
    <View
      onLayout={onLayout}
      style={{
        height,
        borderRadius: radius,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: "#fff",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        marginTop: spacing * 0.5,
      }}
    >
      {!bitmap ? (
        <Text style={{ color: c.textMuted, fontSize: fs.small }}>No image yet</Text>
      ) : bitmap.path === "" ? (
        <Text style={{ color: c.textMuted, fontSize: fs.small }}>Blank image</Text>
      ) : (
        <Svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${bitmap.width} ${bitmap.height}`}
          preserveAspectRatio="xMidYMid meet"
        >
          <Path d={bitmap.path} fill="#000" />
        </Svg>
      )}
    </View>
  );
}
