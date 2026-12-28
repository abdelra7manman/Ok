import { recognizeText } from '@infinitered/react-native-mlkit-text-recognition';
import { scanFromURLAsync, type BarcodeScanningResult, type BarcodeType } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { buildDraft } from './buildDraft';
import type { ContactDraft, TextLine } from './types';

export const BARCODE_TYPES: BarcodeType[] = [
  'qr', 'pdf417', 'aztec', 'datamatrix', 'code128', 'code39', 'code93', 'ean13', 'ean8', 'upc_a', 'upc_e',
];

/** Android reports contact codes both as readable text and as the original payload; we want the payload. */
export const codeContent = (code: BarcodeScanningResult) => code.raw || code.data;

async function readLines(uri: string): Promise<TextLine[]> {
  const { blocks } = await recognizeText(uri);
  return blocks
    .flatMap((block) => block.lines)
    .sort((a, b) => a.frame.top - b.frame.top || a.frame.left - b.frame.left)
    .map((line) => ({ text: line.text, height: line.frame.bottom - line.frame.top }));
}

async function readCodes(uri: string): Promise<string[]> {
  try {
    return (await scanFromURLAsync(uri, BARCODE_TYPES)).map(codeContent);
  } catch (error) {
    // Text alone is still a useful scan.
    console.warn('Barcode scan failed', error);
    return [];
  }
}

/** Read the text and any codes in a photo. Everything runs on the phone; nothing is uploaded. */
export async function scanImage(uri: string, liveCodes: string[] = []): Promise<ContactDraft> {
  // Re-saving applies the photo's rotation and turns HEIC/WebP into a JPEG that both readers accept.
  const image = await ImageManipulator.manipulate(uri).renderAsync();
  const upright = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.95 });
  const [lines, codes] = await Promise.all([readLines(upright.uri), readCodes(upright.uri)]);
  return buildDraft(lines, [...new Set([...liveCodes, ...codes])]);
}
