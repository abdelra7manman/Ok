import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildDraft } from '../src/lib/buildDraft';
import { splitName } from '../src/lib/fields';
import { parseCode } from '../src/lib/parseCode';
import { linesFromText, parseText } from '../src/lib/parseText';

const parse = (text: string) => parseText(linesFromText(text.trim()));

test('business card with a labelled mobile, office and fax', () => {
  const d = parse(`
ACME TECHNOLOGIES
Jane Doe
Senior Sales Manager
M: +1 (202) 555-0143
T: 202-555-0100 ext. 12   F: 202-555-0199
jane.doe@acme.com
www.acme.com
12 Main Street, Suite 400, Washington, DC 20001`);
  assert.equal(d.givenName, 'Jane');
  assert.equal(d.familyName, 'Doe');
  assert.equal(d.jobTitle, 'Senior Sales Manager');
  assert.equal(d.company, 'ACME TECHNOLOGIES');
  assert.deepEqual(d.phones, [
    { label: 'mobile', number: '+1 (202) 555-0143' },
    { label: 'work', number: '202-555-0100 ext. 12' },
    { label: 'faxWork', number: '202-555-0199' },
  ]);
  assert.deepEqual(d.emails, ['jane.doe@acme.com']);
  assert.deepEqual(d.websites, ['www.acme.com']);
  assert.equal(d.address, '12 Main Street, Suite 400, Washington, DC 20001');
});

test('email signature with everything on shared lines', () => {
  const d = parse(`
Best regards,
Omar El Sayed | Product Manager at Nile Soft
Mobile +20 100 123 4567 | omar@nilesoft.com.eg
linkedin.com/in/omarelsayed
Sent from my iPhone`);
  assert.equal(d.givenName, 'Omar');
  assert.equal(d.familyName, 'El Sayed');
  assert.equal(d.jobTitle, 'Product Manager');
  assert.equal(d.company, 'Nile Soft');
  assert.deepEqual(d.phones, [{ label: 'mobile', number: '+20 100 123 4567' }]);
  assert.deepEqual(d.emails, ['omar@nilesoft.com.eg']);
  assert.deepEqual(d.websites, ['linkedin.com/in/omarelsayed']);
});

test('a two-word company above the name does not win over it', () => {
  const d = parse(`
Blue Harbor
Maria Rossi
Architect
maria@blueharbor.it`);
  assert.equal(`${d.givenName} ${d.familyName}`, 'Maria Rossi');
  assert.equal(d.company, 'Blue Harbor');
});

test('larger text helps when there is no email to match', () => {
  const d = parseText([
    { text: 'Quality First', height: 10 },
    { text: 'Sam Carter', height: 40 },
  ]);
  assert.equal(d.familyName, 'Carter');
});

test('repairs spaces that OCR puts in an email', () => {
  assert.deepEqual(parse('E: jane @ acme . com').emails, ['jane@acme.com']);
});

test('registration numbers, dates and postcodes are not phones', () => {
  assert.deepEqual(parse('VAT: 300123456789\nC.R. 1010123456\n2026-12-28\n20001-1234').phones, []);
});

test('the same number in local and international form is kept once', () => {
  assert.equal(parse('+20 100 123 4567\n0100 123 4567').phones.length, 1);
});

test('Arabic signature, with Arabic digits', () => {
  const d = parse(`
مع تحياتي،
أحمد محمود
مدير المبيعات
شركة النور للتجارة
جوال: ٠١٠٠١٢٣٤٥٦٧`);
  assert.equal(d.givenName, 'أحمد');
  assert.equal(d.familyName, 'محمود');
  assert.equal(d.jobTitle, 'مدير المبيعات');
  assert.equal(d.company, 'شركة النور للتجارة');
  assert.deepEqual(d.phones, [{ label: 'mobile', number: '01001234567' }]);
});

test('names: titles, credentials, capitals and particles', () => {
  assert.deepEqual(splitName('Dr. JANE DOE, PhD'), { givenName: 'Jane', familyName: 'Doe' });
  assert.deepEqual(splitName('Ludwig van der Berg'), { givenName: 'Ludwig', familyName: 'van der Berg' });
  assert.deepEqual(splitName('Cher'), { givenName: 'Cher', familyName: '' });
});

test('vCard with folding, escapes, groups and quoted-printable', () => {
  const d = parseCode(
    [
      'BEGIN:VCARD', 'VERSION:3.0', 'N:Doe;Jane;;;', 'FN:Jane Doe', 'ORG:Acme\\, Inc.;Sales',
      'TITLE;ENCODING=QUOTED-PRINTABLE;CHARSET=UTF-8:Caf=C3=A9 Manager',
      'item1.TEL;TYPE=CELL:+12025550143', 'TEL;TYPE=WORK,FAX:+12025550199',
      'EMAIL:jane.doe@ac', ' me.com', 'URL:https://acme.com', 'ADR;TYPE=WORK:;;12 Main St;Washington;DC;20001;USA',
      'END:VCARD',
    ].join('\r\n'),
  );
  assert.equal(d.givenName, 'Jane');
  assert.equal(d.company, 'Acme, Inc.');
  assert.equal(d.jobTitle, 'Café Manager');
  assert.deepEqual(d.phones.map((p) => p.label), ['mobile', 'faxWork']);
  assert.deepEqual(d.emails, ['jane.doe@acme.com']);
  assert.equal(d.address, '12 Main St, Washington, DC, 20001, USA');
});

test('MECARD, tel, mailto, WhatsApp, link and plain barcodes', () => {
  const m = parseCode('MECARD:N:Doe,Jane;TEL:+12025550143;EMAIL:j@acme.com;URL:https\\://acme.com;;');
  assert.equal(m.familyName, 'Doe');
  assert.deepEqual(m.websites, ['https://acme.com']);
  assert.equal(parseCode('tel:+12025550143').phones[0].number, '+12025550143');
  assert.deepEqual(parseCode('mailto:j@acme.com?subject=Hi').emails, ['j@acme.com']);
  assert.equal(parseCode('https://wa.me/201001234567').phones[0].number, '+201001234567');
  assert.deepEqual(parseCode('https://acme.com/jane').websites, ['https://acme.com/jane']);
  assert.equal(parseCode('EMP-00042').note, 'EMP-00042');
});

test('a code wins over text, and text fills what the code lacks', () => {
  const d = buildDraft(linesFromText('Jane D0e\nSales Manager\nM: 202 555 0143\nT: 202 555 0100'), [
    'BEGIN:VCARD\nN:Doe;Jane\nTEL;CELL:+12025550143\nEND:VCARD',
  ]);
  assert.equal(d.familyName, 'Doe');
  assert.equal(d.jobTitle, 'Sales Manager');
  assert.deepEqual(d.phones.map((p) => p.number), ['+12025550143', '202 555 0100']);
});
