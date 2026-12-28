import type { TextBox, VisualWord } from '../../modules/card-text';
import { normalizeText } from './fields';
import type { TextLine } from './types';

const ARABIC = /[\u0621-\u064A\u066E-\u06D3]/;
const ARABIC_ALL = new RegExp(ARABIC, 'g');
const DIGIT = /[0-9\u0660-\u0669\u06F0-\u06F9]/;
const MIN_CONFIDENCE = 0.6;

/** Numbers and Latin text keep their order inside right-to-left text. */
const LTR_RUN = /\+?[A-Za-z0-9\u0660-\u0669\u06F0-\u06F9]+(?:[ .:\/%+\-@_]+[A-Za-z0-9\u0660-\u0669\u06F0-\u06F9]+)*|[^]/gu;

/** "دمحأ" as drawn, left to right -> "أحمد" as read. */
export function toReadingOrder(visual: string) {
  // Next to Arabic, "+966" is often drawn with its plus on the right.
  if (!ARABIC.test(visual)) return visual.replace(/^([^+]*\d)\+$/, '+$1');
  return (visual.match(LTR_RUN) ?? []).reverse().join('');
}

type Row = VisualWord[];

/** Follow each word to its neighbours, so that a slightly tilted line stays together. */
function groupRows(words: VisualWord[]): Row[] {
  const rows: Row[] = [];
  for (const word of [...words].sort((a, b) => a.x - b.x)) {
    const row = rows.find((r) => {
      const last = r[r.length - 1];
      const size = Math.min(last.height, word.height);
      const gap = word.x - word.width / 2 - (last.x + last.width / 2);
      return Math.abs(last.y - word.y) < size * 0.5 && gap < size * 2.5;
    });
    if (row) row.push(word);
    else rows.push([word]);
  }
  return rows;
}

/** A phone number split into pieces starts with "+" or "0", whichever end that is on. */
function orderNumbers(run: Row) {
  const first = run[0].text;
  const last = run[run.length - 1].text;
  const starts = (text: string) => /^\+|\+$/.test(text) || /^[(]?[0\u0660\u06F0]/.test(text);
  const plus = (text: string) => text.includes('+');
  const reversed = plus(last) ? !plus(first) : starts(last) && !starts(first);
  return reversed ? [...run].reverse() : run;
}

function rowText(row: Row) {
  const joined = (words: Row) => words.map((w) => toReadingOrder(w.text.trim())).join(' ');
  if (!row.some((w) => ARABIC.test(w.text))) return joined(orderNumbers(row));

  // Right to left overall, but a run of numbers or Latin words has an order of its own.
  const parts: string[] = [];
  let run: Row = [];
  const flush = () => {
    if (run.length) parts.unshift(joined(run.some((w) => DIGIT.test(w.text)) ? orderNumbers(run) : run));
    run = [];
  };
  for (const word of row) {
    if (ARABIC.test(word.text)) {
      flush();
      parts.unshift(joined([word]));
    } else run.push(word);
  }
  flush();
  // The reader often takes the title "د" (Dr.) for a Latin J.
  return parts.join(' ').replace(/^J(?=[.\s])/, 'د');
}

function boxOf(row: Row): TextBox {
  const left = Math.min(...row.map((w) => w.x - w.width / 2));
  const right = Math.max(...row.map((w) => w.x + w.width / 2));
  const heights = row.map((w) => w.height).sort((a, b) => a - b);
  return {
    text: repairNumberOrder(rowText(row)).replace(STRAY_DIGIT, '$1'),
    x: (left + right) / 2,
    y: row.reduce((sum, w) => sum + w.y, 0) / row.length,
    width: right - left,
    height: heights[Math.floor(heights.length / 2)],
  };
}

/** The edge of a full phone number, read a second time as a digit of its own. */
const STRAY_DIGIT = /(\d{9,}) \d(?!\d)/;

const NUMBER_GROUPS = /\+?\d+(?:[ -]\d+){1,5}\+?/g;

/**
 * Both phones' readers can return a number drawn inside Arabic text with its groups backwards:
 * "+4567 123 50 966" for +966 50 123 4567. A country or area code is short and comes first, so a
 * long first group with a short code at the end gives it away.
 */
export function repairNumberOrder(line: string) {
  return normalizeText(line).replace(NUMBER_GROUPS, (number) => {
    const groups = number.replace(/\+/g, '').split(/[ -]/);
    const first = groups[0];
    const last = groups[groups.length - 1];
    const international = number.includes('+');
    const backwards = first.length >= 4 && last.length <= 3 && (international || last.startsWith('0'));
    if (backwards) groups.reverse();
    else if (!number.endsWith('+')) return number;
    return (international ? '+' : '') + groups.join(' ');
  });
}

const overlaps = (a: TextBox, b: TextBox) =>
  Math.abs(a.y - b.y) < Math.max(a.height, b.height) * 0.6 &&
  Math.abs(a.x - b.x) < (a.width + b.width) / 2;

export const toTextLines = (boxes: TextBox[]): TextLine[] =>
  [...boxes]
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map(({ text, height }) => ({ text, height }));

/**
 * Join the two Android readers. The Latin one is better at Latin text but turns Arabic into nonsense,
 * so rows with Arabic letters or digits come from the Arabic reader and the rest from the Latin one.
 */
export function combineReaders(latin: TextBox[], words: VisualWord[]): TextLine[] {
  const rows = groupRows(words.filter((w) => w.confidence >= MIN_CONFIDENCE && w.text.trim()));
  const hasArabic = (row: Row) => {
    const text = row.map((w) => w.text).join('');
    // One stray letter can be a misread logo or icon.
    return (text.match(ARABIC_ALL)?.length ?? 0) >= 2 || /[\u0660-\u0669\u06F0-\u06F9]{4,}/.test(text);
  };
  const arabicRows = rows.filter(hasArabic);
  if (!arabicRows.length) return toTextLines(latin);

  const arabic = arabicRows.map(boxOf);
  const kept = latin.filter((line) => !arabic.some((row) => overlaps(row, line)));
  const missed = rows
    .filter((row) => !hasArabic(row))
    .map(boxOf)
    .filter((row) => !kept.some((line) => overlaps(row, line)));
  return toTextLines([...arabic, ...kept, ...missed]);
}
