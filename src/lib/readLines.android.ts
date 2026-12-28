import { recognizeText } from '@infinitered/react-native-mlkit-text-recognition';

import CardText from '../../modules/card-text';
import { combineReaders } from './arabicLines';
import type { TextLine } from './types';

async function readArabic(uri: string) {
  try {
    return await CardText.readWords(uri);
  } catch (error) {
    // A Latin card can still be read without it.
    console.warn('Arabic reader failed', error);
    return [];
  }
}

export async function readLines(uri: string): Promise<TextLine[]> {
  const [{ blocks }, words] = await Promise.all([recognizeText(uri), readArabic(uri)]);
  const latin = blocks
    .flatMap((block) => block.lines)
    .map(({ text, frame }) => ({
      text,
      x: (frame.left + frame.right) / 2,
      y: (frame.top + frame.bottom) / 2,
      width: frame.right - frame.left,
      height: frame.bottom - frame.top,
    }));
  return combineReaders(latin, words);
}
