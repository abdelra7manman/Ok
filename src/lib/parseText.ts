import { addPhone, addUnique, cleanName, digitsOf, normalizeText, phoneLabelFrom, splitName, urlKey } from './fields';
import { emptyDraft, type ContactDraft, type TextLine } from './types';

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi;
const URL =
  /(?:https?:\/\/|www\.)[^\s|,;<>]+|\b(?:[a-z0-9-]+\.)+(?:com|net|org|edu|gov|io|co|ai|app|dev|info|biz|me|tech|eg|sa|ae|qa|kw|bh|om|jo|lb|ma|uk|us|ca|de|fr|es|it|nl|eu|in|au|tr|pk|za)\b(?:\/[^\s|,;<>]*)?/gi;
const PHONE = /(?:\+|\b00)?\(?\d[\d\s().\-\/]{5,}\d(?:\s*(?:ext|x)\.?\s*\d{1,5}\b)?/gi;
const NOT_A_PHONE =
  /(?:\b(?:vat|tax|trn|cr|c\.r|reg(?:istration)?|licen[cs]e|iban|account|id|zip|p\.?\s?o\.?\s?box)\b|ص\.?\s?ب|سجل)[^\d+]*$/i;
const DATE = /^(?:\d{4}[-\/.]\d{1,2}[-\/.]\d{1,2}|\d{1,2}[-\/.]\d{1,2}[-\/.]\d{4})$/;

const TITLE =
  /\b(?:manager|director|engineer|developer|officer|president|vp|ceo|cto|cfo|coo|cmo|cio|chief|head|lead|leader|founder|co-?founder|owner|partner|consultant|analyst|designer|architect|specialist|coordinator|supervisor|executive|assistant|associate|accountant|auditor|lawyer|attorney|advisor|adviser|representative|agent|administrator|secretary|chairman|chairwoman|chairperson|professor|lecturer|teacher|doctor|physician|surgeon|dentist|pharmacist|nurse|technician|scientist|researcher|editor|writer|photographer|strategist|planner|buyer|recruiter|trainer|broker|realtor|intern|programmer|marketer)\b|مدير|مهندس|رئيس|محاسب|استشاري|مستشار|أخصائي|اخصائي|محامي|مندوب|مشرف|مصمم|مطور|طبيب|منسق/i;
const COMPANY =
  /\b(?:inc|llc|l\.l\.c|ltd|limited|corp|corporation|company|co\.|gmbh|plc|s\.?a\.?e|llp|group|holding|holdings|solutions|technologies|technology|systems|services|industries|enterprises?|consulting|partners|associates|bank|university|hospital|clinic|agency|studio|studios|labs?|institute|foundation|trading|contracting|international|software|logistics|pharma|realty|ventures|capital)\b|شركة|مؤسسة|مجموعة|بنك|جامعة|مستشفى/i;
const ADDRESS =
  /\b(?:street|st\.|avenue|ave|road|rd|boulevard|blvd|lane|ln\.|drive|suite|ste\.?\s*\d|floor|flr|building|bldg|tower|plaza|p\.?\s?o\.?\s?box|district|zone|highway|hwy|square)\b|شارع|مبنى|الدور|برج|طريق|ص\.\s?ب|\b[A-Z]{2}\s+\d{5}\b/i;
const NOISE =
  /^(?:(?:best|kind|warm|with)?\s*(?:regards|wishes)|sincerely|yours\b.*|thanks?\b.*|thank you\b.*|cheers|sent from\b.*|get outlook\b.*|--+|__+|مع (?:خالص )?(?:التحية|تحياتي).*|تحياتي)[,.!\s]*$/i;
const DISCLAIMER = /\b(?:confidential|intended recipient|disclaimer|please consider the environment)\b/i;
/** A bare label left behind once its value has been taken out: "Tel:", "E", "Mobile". */
const LABEL_ONLY =
  /^(?:(?:tel(?:ephone)?|phone|ph|mob(?:ile)?|cell|direct|office|fax|e-?mail|mail|web(?:site)?|url|whats\s?app|address|add|linkedin|[tpmcfewodha]|ext|هاتف|تليفون|ت|جوال|موبايل|محمول|فاكس|بريد|الموقع|البريد الإلكتروني)[\s:.\/&+()-]*)+$/i;
const FIELD_LABEL = /^\s*(?:name|title|position|company|organi[sz]ation|address|add|a)\s*:\s*/i;

const FREE_MAIL = new Set(
  'gmail googlemail yahoo hotmail outlook live icloud me aol proton protonmail msn'.split(' '),
);
const SECOND_LEVEL = new Set(['com', 'co', 'net', 'org', 'gov', 'edu', 'ac']);

const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** The "acme" in mail.acme.com.eg. */
function domainName(host: string) {
  const parts = host.toLowerCase().split('.').slice(0, -1);
  if (parts.length > 1 && SECOND_LEVEL.has(parts[parts.length - 1])) parts.pop();
  return parts[parts.length - 1] ?? '';
}

/** OCR likes to split addresses: "jane @ acme . com", "jane@acme. .com". */
const repairEmails = (line: string) =>
  line.includes('@')
    ? line
        .replace(/\s*@\s*/g, '@')
        .replace(/(@[\w-]+)[\s.]*\.[\s.]*(?=[a-z]{2,}\b)/gi, '$1.')
        .replace(/(@[\w-]+\.(?:com|net|org|edu|gov|co))[\s.]*\.[\s.]*(?=[a-z]{2}\b)/gi, '$1.')
    : line;

type Candidate = { text: string; height: number; index: number };

function nameScore(c: Candidate, mailboxes: string[], maxHeight: number) {
  const name = cleanName(c.text);
  const words = name.split(/\s+/);
  if (/\d/.test(name) || words.length > 5 || !/^[\p{L}\p{M}\s.'’-]+$/u.test(name)) return -Infinity;
  if (TITLE.test(name)) return -Infinity;

  let score = words.length >= 2 && words.length <= 4 ? 3 : -1;
  if (COMPANY.test(name)) score -= 6;
  if (ADDRESS.test(name)) score -= 4;
  // Latin names are capitalised; slogans usually are not.
  if (words.some((w) => /^[a-z]/.test(w) && w.length > 3)) score -= 3;
  if (cleanName(c.text) !== c.text.trim()) score += 2; // had "Dr." or "PhD"
  if (c.index === 0) score += 1;
  if (maxHeight > 0) score += (c.height / maxHeight) * 1.5;

  const parts = words.map(squash).filter((w) => w.length > 1);
  for (const mailbox of mailboxes) {
    const hits = parts.filter((p) => mailbox.includes(p)).length;
    const initialAndLast =
      parts.length > 1 && mailbox === parts[0][0] + parts[parts.length - 1];
    if (hits > 0 || initialAndLast) {
      score += 3 + hits;
      break;
    }
  }
  return score;
}

export function parseText(lines: TextLine[]): ContactDraft {
  const draft = emptyDraft();
  const rest: Candidate[] = [];
  const address: string[] = [];

  for (const { text, height = 0 } of lines) {
    let line = repairEmails(normalizeText(text)).trim();
    if (!line || NOISE.test(line) || DISCLAIMER.test(line)) continue;

    line = line.replace(EMAIL, (match) => {
      addUnique(draft.emails, match.toLowerCase());
      return ' ';
    });
    line = line.replace(URL, (match) => {
      addUnique(draft.websites, match.replace(/[.)\]]+$/, ''), urlKey);
      return ' ';
    });

    let previousEnd = 0;
    line = line.replace(PHONE, (match, offset: number, whole: string) => {
      const prefix = whole.slice(previousEnd, offset);
      const digits = digitsOf(match.replace(/(?:ext|x).*$/i, ''));
      const value = match.trim();
      if (
        digits.length < 7 ||
        digits.length > 15 ||
        DATE.test(value) ||
        /^\d{5}-\d{4}$/.test(value) ||
        NOT_A_PHONE.test(prefix)
      ) {
        return match;
      }
      previousEnd = offset + match.length;
      // Keep the bracket of "(202) 555..." but not a stray one.
      const number = value.includes(')') ? value : value.replace('(', '');
      addPhone(draft.phones, { label: phoneLabelFrom(prefix), number: number.replace(/\s+/g, ' ') });
      return ' | ';
    });

    if (ADDRESS.test(line) && !TITLE.test(line)) {
      const cleaned = line.replace(FIELD_LABEL, '').replace(/[\s|]+$/, '').trim();
      if (cleaned) address.push(cleaned);
      continue;
    }

    for (const piece of line.split(/\s*[|•·]\s*|\s+[-–—]\s+|\s{3,}/)) {
      const cleaned = piece.replace(FIELD_LABEL, '').replace(/^[\s,:;\/-]+|[\s,:;\/-]+$/g, '');
      if (cleaned.length < 2 || LABEL_ONLY.test(cleaned) || !/\p{L}/u.test(cleaned)) continue;
      rest.push({ text: cleaned, height, index: rest.length });
    }
  }

  draft.address = address.join(', ');

  const mailboxes = draft.emails.map((e) => squash(e.split('@')[0]));
  const domains = [
    ...draft.emails.map((e) => domainName(e.split('@')[1])),
    ...draft.websites
      .filter((w) => !/linkedin|facebook|instagram|twitter|wa\.me/i.test(w))
      .map((w) => domainName(urlKey(w).split('/')[0])),
  ].filter((d) => d && !FREE_MAIL.has(d));
  const matchesDomain = (text: string) =>
    domains.some((d) => {
      const s = squash(text);
      const key = squash(d);
      return s.length > 2 && (s.includes(key) || key.includes(s));
    });

  const take = (c: Candidate | undefined) => {
    if (c) rest.splice(rest.indexOf(c), 1);
    return c?.text ?? '';
  };

  // Name
  const maxHeight = Math.max(0, ...rest.map((c) => c.height));
  let best: Candidate | undefined;
  let bestScore = 0;
  for (const c of rest) {
    const inMailbox = mailboxes.some((m) => m.includes(squash(cleanName(c.text))));
    const score = nameScore(c, mailboxes, maxHeight) - (matchesDomain(c.text) && !inMailbox ? 4 : 0);
    if (score > bestScore) {
      best = c;
      bestScore = score;
    }
  }
  Object.assign(draft, splitName(take(best)));

  // Job title, which may carry the company: "Sales Manager at Acme", "CEO, Acme".
  const title = take(rest.find((c) => TITLE.test(c.text)));
  const joined = title.match(/^(.*?)(?:\s+(?:at|@)\s+|\s*,\s*)(.+)$/i);
  if (joined && TITLE.test(joined[1]) && !TITLE.test(joined[2]) &&
      (/\s(?:at|@)\s/i.test(title) || COMPANY.test(joined[2]) || matchesDomain(joined[2]))) {
    draft.jobTitle = joined[1];
    draft.company = joined[2];
  } else {
    draft.jobTitle = title;
  }

  // Company
  if (!draft.company) {
    draft.company = take(
      rest.find((c) => matchesDomain(c.text)) ?? rest.find((c) => COMPANY.test(c.text)),
    );
  }

  return draft;
}

export const linesFromText = (text: string): TextLine[] =>
  text.split(/\r?\n/).map((line) => ({ text: line }));
