import assert from 'node:assert/strict';
import { test } from 'node:test';

import { matchCommand } from '../src/lib/voiceCommands';

test('English and Arabic commands', () => {
  for (const t of ['Scan contact', 'scan', 'scan the card please', 'سكان كونتاكت', 'امسح الكارت', 'صوّر']) {
    assert.equal(matchCommand(t), 'scan', t);
  }
  for (const t of ['Save contact.', 'save', 'سيف كونتاكت', 'احفظ', 'إحفظ الرقم']) {
    assert.equal(matchCommand(t), 'save', t);
  }
});

test('ordinary talk and mixed commands do nothing', () => {
  for (const t of ["don't save", 'save me a seat', 'contact', 'scan save', '', 'لا متحفظش', 'لا احفظ']) {
    assert.equal(matchCommand(t), null, t);
  }
});
