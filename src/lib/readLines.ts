import CardText from '../../modules/card-text';
import { toTextLines } from './arabicLines';
import type { TextLine } from './types';

/** iOS. Android has its own version in readLines.android.ts. */
export async function readLines(uri: string): Promise<TextLine[]> {
  return toTextLines(await CardText.readLines(uri));
}
