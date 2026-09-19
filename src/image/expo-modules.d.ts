/**
 * Ambient type declarations for optional Expo modules used by the image pipeline.
 */

declare module "expo-document-picker" {
  export interface DocumentPickerAsset {
    uri: string;
    name: string;
    size?: number;
    mimeType?: string;
    lastModified?: number;
    file?: File;
    base64?: string;
  }

  export interface DocumentPickerOptions {
    type?: string | string[];
    copyToCacheDirectory?: boolean;
    multiple?: boolean;
  }

  export interface DocumentPickerCanceledResult {
    canceled: true;
    assets: null;
  }

  export interface DocumentPickerSuccessResult {
    canceled: false;
    assets: DocumentPickerAsset[];
  }

  export type DocumentPickerResult = DocumentPickerCanceledResult | DocumentPickerSuccessResult;

  export function getDocumentAsync(options?: DocumentPickerOptions): Promise<DocumentPickerResult>;
}

declare module "expo-file-system" {
  export function readAsStringAsync(
    fileUri: string,
    options?: { encoding?: string; length?: number; position?: number },
  ): Promise<string>;
}
