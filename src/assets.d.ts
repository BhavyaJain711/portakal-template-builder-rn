declare module "*.ttf" {
  const asset: number | string;
  export default asset;
}

declare module "expo-font" {
  export function loadAsync(
    fonts: Record<string, number | string | { uri: string }>,
  ): Promise<void>;
}
