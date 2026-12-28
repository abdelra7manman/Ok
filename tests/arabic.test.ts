import assert from 'node:assert/strict';
import { test } from 'node:test';

import { combineReaders, repairNumberOrder, toReadingOrder } from '../src/lib/arabicLines';
import { buildDraft } from '../src/lib/buildDraft';
import { splitName } from '../src/lib/fields';

const reverse = (s: string) => [...s].reverse().join('');
const word = (text: string, x: number, y: number, width = 100, confidence = 0.95) => ({
  text, x, y, width, height: 45, confidence,
});
const ar = (text: string, x: number, y: number, width = 100) => word(reverse(text), x, y, width);

test('reading order keeps numbers and Latin text intact', () => {
  assert.equal(toReadingOrder('دمحأ'.split('').join('')), 'أحمد');
  assert.equal(toReadingOrder(`01001234567 :${reverse('جوال')}`), 'جوال: 01001234567');
  assert.equal(toReadingOrder('966+'), '+966');
  assert.equal(toReadingOrder('jane@acme.com'), 'jane@acme.com');
});

test('phone pieces are put in order whichever way they are drawn', () => {
  const label = ar('هاتف', 1196, 440, 73);
  const rightToLeft = [label, word('966+', 1120, 440, 78), word('50', 1060, 442, 49), word('123', 1009, 443, 63), word('4567', 935, 444, 81)];
  const leftToRight = [label, word('+966', 935, 440, 78), word('50', 1009, 442, 49), word('123', 1060, 443, 63), word('4567', 1125, 444, 60)];
  for (const words of [rightToLeft, leftToRight]) {
    assert.equal(combineReaders([], words)[0].text, 'هاتف +966 50 123 4567');
  }
});

test('Arabic card, with the Latin reader’s nonsense dropped and its email kept', () => {
  const words = [
    ar('مستشفى', 1168, 168, 140), ar('السلام', 1044, 162), ar('الدولي', 940, 164),
    ar('د', 1210, 278, 40), ar('سارة', 1124, 276, 121), ar('إبراهيم', 980, 276, 150),
    ar('استشاري', 1174, 360, 125), ar('أطفال', 1050, 356),
    ar('موبايل', 1187, 468, 95), word('٠١٢٢٣٤٥٦٧٨٩', 1067, 463, 150),
    word('sara@alsalam.', 1079, 517, 200), word('.com', 1198, 521, 63),
  ];
  const latin = [
    { text: 'jgul pdludl', x: 1050, y: 165, width: 360, height: 40 },
    { text: 'sara@alsalam.com', x: 1100, y: 519, width: 260, height: 34 },
  ];
  const d = buildDraft(combineReaders(latin, words), []);
  assert.equal(d.givenName, 'سارة');
  assert.equal(d.familyName, 'إبراهيم');
  assert.equal(d.jobTitle, 'استشاري أطفال');
  assert.equal(d.company, 'مستشفى السلام الدولي');
  assert.deepEqual(d.phones, [{ label: 'mobile', number: '01223456789' }]);
  assert.deepEqual(d.emails, ['sara@alsalam.com']);
});

test('a card with no Arabic uses the Latin reader alone', () => {
  const latin = [{ text: 'Jane Doe', x: 100, y: 50, width: 150, height: 40 }];
  const lines = combineReaders(latin, [word('Jane', 60, 50), word('Dce', 140, 50), ar('ل', 400, 400)]);
  assert.deepEqual(lines, [{ text: 'Jane Doe', height: 40 }]);
});

test('Arabic compound family names stay whole', () => {
  assert.deepEqual(splitName('أحمد محمود عبد الله'), { givenName: 'أحمد محمود', familyName: 'عبد الله' });
});

test('an email split at its dots is joined, but not to a following website', () => {
  assert.deepEqual(buildDraft([{ text: 'ahmed@alnoor. .com. .eg' }], []).emails, ['ahmed@alnoor.com.eg']);
  const d = buildDraft([{ text: 'jane@acme.com. www.acme.com' }], []);
  assert.deepEqual(d.emails, ['jane@acme.com']);
  assert.deepEqual(d.websites, ['www.acme.com']);
});

test('numbers that Apple’s reader returns backwards are turned round, others are left alone', () => {
  assert.equal(repairNumberOrder('هاتف: +4567 123 50 966'), 'هاتف: +966 50 123 4567');
  assert.equal(repairNumberOrder('ت: 1234 2735 02'), 'ت: 02 2735 1234');
  for (const number of [
    '+966 50 123 4567', '+20 100 123 4567', '+20100 123 4567', '02 2735 1234', '202 555 0100',
    '+1 202 555 0143', '0100 123 4567', '+966501234567', '+33 1 23 45 67 89',
  ]) {
    assert.equal(repairNumberOrder(number), number);
  }
});

test('whole Arabic lines keep the spaces between their words', () => {
  const lines = combineReaders([], [
    word(reverse('شركة النور للتجارة'), 900, 100, 400),
    word(`${reverse('هاتف')} 966+`, 1000, 200, 200), word('4567 123 50', 750, 200, 260),
    ar('جوال:', 1000, 300), word('01001234567 7', 800, 300, 250),
    word('J', 1100, 400, 30), ar('سارة إبراهيم', 950, 400, 250),
  ]).map((l) => l.text);
  assert.equal(lines[0], 'شركة النور للتجارة');
  assert.equal(lines[2], 'جوال: 01001234567');
  assert.equal(lines[3], 'د سارة إبراهيم');
});
