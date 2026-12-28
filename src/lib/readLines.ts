import CardText from '../../modules/card-text';
import { repairNumberOrder, toTextLines } from './arabicLines';
import type { TextLine } from './types';

/** iOS. Android has its own version in readLines.android.ts. */
export async function readLines(uri: string): Promise<TextLine[]> {
  const lines = await CardText.readLines(uri);
  return toTextLines(lines.map((line) => ({ ...line, text: repairNumberOrder(line.text) })));
}
