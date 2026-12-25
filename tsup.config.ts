import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm", "cjs"],
  dts: true,
  sourcemap: true,
  clean: true,
  // Peer deps stay external — the consumer provides them.
  external: [
    "react",
    "react-native",
    "react-native-svg",
    "react-native-view-shot",
    "react-native-web",
    "portakal-lite",
    "portakal-template",
    "expo-image-picker",
    "expo-image-manipulator",
    "expo-font",
    /\.ttf$/,
  ],
  outExtension({ format }) {
    return { js: format === "cjs" ? ".cjs" : ".mjs" };
  },
});
