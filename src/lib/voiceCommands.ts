export type VoiceCommand = 'scan' | 'save';

// An Arabic recogniser writes "scan contact" as "سكان كونتاكت", so both spellings are listed.
const COMMANDS: [VoiceCommand, RegExp][] = [
  ['save', /^(?:save|سيف|احفظ|حفظ|سجل)$/],
  ['scan', /^(?:scan|سكان|اسكان|سكن|امسح|صور)$/],
];
const FILLERS =
  /^(?:please|the|this|a|new|contact|contacts|card|photo|now|كونتاكت|كونتكت|كارت|الكارت|كرت|الكرت|جهة|الاتصال|اتصال|الاسم|الرقم|صورة|من|فضلك|لو|سمحت|دلوقتي|ال)$/;

/** Only a phrase made entirely of command words counts, so ordinary talk does not trigger anything. */
export function matchCommand(transcript: string): VoiceCommand | null {
  const words = transcript
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '') // Arabic vowel marks and stretching
    .replace(/[أإآ]/g, 'ا')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  let found: VoiceCommand | null = null;
  for (const word of words) {
    const command = COMMANDS.find(([, pattern]) => pattern.test(word))?.[0];
    if (command && (!found || found === command)) found = command;
    else if (!FILLERS.test(word)) return null;
  }
  return found;
}
