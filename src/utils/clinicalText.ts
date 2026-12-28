/** One displayed line of clinical text. Marker, label and text appear in source order. */
export interface ClinicalLine {
  /** List marker exactly as typed in the sheet, e.g. `i)`, `i) & ii)` or `-`. */
  marker?: string;
  /** Leading label exactly as typed, e.g. `ADULT:` or `Maintenance:`. */
  label?: string;
  text: string;
}

export interface ClinicalTextOptions {
  /** Detect age-group and dosing-phase labels anywhere in the text. */
  dosage?: boolean;
  /** Start a new line at each sentence. */
  sentences?: boolean;
}

interface Break {
  start: number;
  end: number;
  kind: 'marker' | 'label' | 'plain';
}

const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];
const MARKER = String.raw`\(?(?:[ivx]{1,4}|[a-h]|\d{1,2})\)`;
const AND = String.raw`\s*(?:,|&|and)\s*`;
/** Also covers `i), ii) & iii)`, the typo `iii & iv)`, and `i.` before a capital. */
const MARKER_GROUP = new RegExp(
  String.raw`(?:[ivx]{1,4}${AND})?${MARKER}(?:${AND}${MARKER})*(?:\s*:)?|[ivx]{1,4}\.(?=\s+[A-Z])`,
  'g'
);
const MARKER_VALUE = /[ivx]{1,4}|[a-h]|\d{1,2}/g;
const BULLET = /•|[-–](?=\s+[A-Za-z(≥])/g;

/** Label body that stays inside one clause and never contains a dose. */
const labelBody = (max: number) =>
  String.raw`(?:(?!\d\s*(?:mg|mcg|ml|g|iu|units?)\b)[^.;:\n]){0,${max}}`;

const ANYWHERE_LABEL = new RegExp(
  String.raw`(?:Indication\s*\d+|INDICATION\s*\(\d+\)(?:\s*\([^)]*\))?|(?:Prescriber [Cc]ategory|PRESCRIBER CATEGORY) [A-Z][A-Z/*+]*|CATATAN|Potentially [Ff]atal|Use in ${labelBody(50)})\s*:|Indication\s*\([ivx]+\)(?:${labelBody(50)}:)?`,
  'g'
);
const AGE = 'ADULTS?|CHILD(?:REN)?|INFANTS?|NEONATES?|ELDERLY|Adults?|Child(?:ren)?|Infants?|Neonates?|Elderly';
const PHASE = 'Initial|Maintenance|Loading|Maximum|Max|Titration|Induction|Step \\d';
const DOSAGE_LABEL = new RegExp(
  String.raw`(?:${AGE})\b${labelBody(60)}:|(?:ADULTS?|CHILD(?:REN)?|INFANTS?|ELDERLY)(?:\s+-(?=\s)|;)|(?:${PHASE})(?: daily)?(?: dose)?\s*:`,
  'g'
);
const SENTENCE_LABEL = new RegExp(String.raw`[A-Z]${labelBody(48)}:(?=\s|$)`, 'y');

/** Alerts often typed straight after the previous sentence without a full stop. */
const ALERT = /NPRA Safety Alert/g;
/** General advice that often follows the last dose without a full stop. */
const DOSAGE_NOTE = /(?:Dosing|The dosing) is (?=individuali[sz]ed|according)/g;
/** Age ranges used as labels, e.g. `6 - 12 years :` or `3-5 years old (body weight 15-19kg):`. */
const AGE_RANGE_LABEL =
  /(?<=[;,.)]\s*)\d+\s*(?:-|–|to)\s*<?\s*\d+\s*(?:years|yrs?|months?|mths?)(?: old)?(?:\s*\([^)]*\))?\s*:/g;
/** Age groups typed without a colon. They still need their own line, away from the previous dose. */
const UNLABELLED_AGE = new RegExp(
  String.raw`(?:ADULTS?|CHILD(?:REN)?|INFANTS?|NEONATES?|ELDERLY)\b|(?<=[.;]\s*)(?:${AGE}|Childn|Adolescents?)\b`,
  'g'
);

/** Words that tie what follows to what came before, so a line must not start after them. */
const JOINING_WORD = /(?:^|[\s(])(?:and|or|for|in|to|with|of|than|the|indications?|&|\/)\s*$/i;
const ABBREVIATION = /(?:^|[\s(])(?:e\.g|eg|i\.e|ie|vs|st|no|ruj|dr|approx|spp?|jld|[a-z]|[ivx]+|\d+)\.$/i;

const withoutSpace = (value: string) => value.replace(/\s+/g, '');
const collapse = (value: string) => value.replace(/\s+/g, ' ').trim();

/** True for each position that sits inside parentheses. Unmatched `)`, as in `i)`, is ignored. */
function findParenthesised(text: string): boolean[] {
  let depth = 0;
  return Array.from(text, (_, i) => i).map((i) => {
    if (text[i] === ')') depth = Math.max(0, depth - 1);
    const inside = depth > 0;
    if (text[i] === '(') depth += 1;
    return inside;
  });
}

function markerValue(body: string): { family: string; value: number } {
  if (/^\d+$/.test(body)) return { family: 'number', value: Number(body) };
  const roman = ROMAN.indexOf(body);
  if (roman >= 0) return { family: 'roman', value: roman + 1 };
  return { family: 'letter', value: body.charCodeAt(0) - 96 };
}

/** Finds list markers that form a real sequence starting at the first value. */
function findMarkers(text: string, canStart: (i: number) => boolean): Break[] {
  const found: Array<Break & { family: string }> = [];
  const highest: Record<string, number> = {};
  for (const match of text.matchAll(MARKER_GROUP)) {
    const start = match.index;
    if (!canStart(start)) continue;
    const values = match[0].replace(/and/g, '&').match(MARKER_VALUE) ?? [];
    const members = values.map(markerValue);
    const { family, value } = members[0];
    // Some lists leave out the first `i)`
    const reached = highest[family] ?? (family === 'roman' && value === 2 ? 1 : 0);
    if (value < 1 || value > reached + 1) continue;
    const top = Math.max(...members.map((m) => m.value));
    highest[family] = value === 1 ? top : Math.max(reached, top);
    found.push({ start, end: start + match[0].length, kind: 'marker', family });
  }
  return found.filter(
    (item) =>
      found.filter((other) => other.family === item.family).length > 1 ||
      /[,&]|and|^ii\)/.test(text.slice(item.start, item.end))
  );
}

function findSentenceStarts(text: string, inside: boolean[]): number[] {
  const starts: number[] = [];
  for (const match of text.matchAll(/\.(?:\s+(?=[A-Z(•-])|(?=[A-Z][a-z]))/g)) {
    const dot = match.index;
    const glued = match[0] === '.';
    if (inside[dot] || ABBREVIATION.test(text.slice(0, dot + 1))) continue;
    if (glued && !/[a-z)]/.test(text[dot - 1] ?? '')) continue;
    starts.push(dot + match[0].length);
  }
  return starts;
}

function layOut(text: string, { dosage, sentences }: ClinicalTextOptions): ClinicalLine[] {
  const inside = findParenthesised(text);
  const canStart = (i: number) =>
    !inside[i] &&
    (i === 0 || /[\s.;,:)]/.test(text[i - 1])) &&
    !JOINING_WORD.test(text.slice(Math.max(0, i - 14), i));
  const canStartMarker = (i: number) => canStart(i) || (!inside[i] && /\s(?:or|for)\s$/.test(text.slice(0, i)));
  /** Ends a label after its colon, keeping a `)` typed after the colon with it. */
  const labelEnd = (end: number) =>
    end + (inside[end - 1] ? (text.slice(end).match(/^\s*\)/)?.[0].length ?? 0) : 0);

  const breaks: Break[] = [];
  const add = (next: Break) => {
    if (!breaks.some((b) => next.start < b.end && b.start < Math.max(next.end, next.start + 1))) {
      breaks.push(next);
    }
  };

  findMarkers(text, canStartMarker).forEach(add);
  for (const match of text.matchAll(BULLET)) {
    const before = text.slice(0, match.index).trimEnd();
    if (!inside[match.index] && (match[0] === '•' || before === '' || /(?:[.:;]|\sor)$/.test(before))) {
      add({ start: match.index, end: match.index + 1, kind: 'marker' });
    }
  }
  for (const pattern of dosage ? [ANYWHERE_LABEL, DOSAGE_LABEL, AGE_RANGE_LABEL] : [ANYWHERE_LABEL]) {
    for (const match of text.matchAll(pattern)) {
      if (canStart(match.index)) {
        const end = labelEnd(match.index + match[0].length);
        add({ start: match.index, end, kind: 'label' });
      }
    }
  }

  const lineStarts = [...text.matchAll(/\n\s*/g)].map((m) => m.index + m[0].length);
  const sentenceStarts = findSentenceStarts(text, inside);
  const afterMarkers = breaks
    .filter((b) => b.kind === 'marker')
    .map((b) => b.end + (text.slice(b.end).match(/^\s*/)?.[0].length ?? 0));
  for (const start of [0, ...lineStarts, ...sentenceStarts, ...afterMarkers]) {
    SENTENCE_LABEL.lastIndex = start;
    const match = SENTENCE_LABEL.exec(text);
    if (match && !inside[start + match[0].length - 1]) {
      add({ start, end: start + match[0].length, kind: 'label' });
    }
  }

  for (const pattern of dosage ? [ALERT, DOSAGE_NOTE, UNLABELLED_AGE] : [ALERT]) {
    for (const match of text.matchAll(pattern)) {
      if (canStart(match.index)) add({ start: match.index, end: match.index, kind: 'plain' });
    }
  }
  // Only the first sentence after `Max:` is the maximum dose
  for (const limit of dosage ? breaks.filter((b) => /^max/i.test(text.slice(b.start, b.end))) : []) {
    const next = sentenceStarts.find((start) => start > limit.end);
    if (next !== undefined) add({ start: next, end: next, kind: 'plain' });
  }

  // A heading typed after a full stop, such as `Vertigo` before `Adult:`, is not part of the dose above it
  for (const next of breaks.filter((b) => b.kind !== 'plain')) {
    const start = sentenceStarts.filter((i) => i < next.start).pop();
    if (start === undefined || breaks.some((b) => b.start >= start && b.start < next.start)) continue;
    const heading = text.slice(start, next.start).trim();
    if (/:$/.test(heading) || /^[^\d.;,]*[^\d.;,\s]$/.test(heading)) {
      add({ start, end: start, kind: 'plain' });
    }
  }

  // Line breaks typed in the sheet replace sentence detection
  const plainStarts = sentences && lineStarts.length === 0 ? sentenceStarts : [];
  for (const start of [0, ...lineStarts, ...plainStarts]) {
    if (start < text.length) add({ start, end: start, kind: 'plain' });
  }
  breaks.sort((a, b) => a.start - b.start);

  const lines: ClinicalLine[] = [];
  breaks.forEach((current, index) => {
    const lead = text.slice(current.start, current.end);
    const body = collapse(text.slice(current.end, breaks[index + 1]?.start));
    const previous = lines[lines.length - 1];
    const awaitingText = previous?.marker && !previous.label && !previous.text;
    if (current.kind === 'marker') {
      lines.push({ marker: collapse(lead), text: body });
    } else if (current.kind === 'label') {
      if (awaitingText) Object.assign(previous, { label: collapse(lead), text: body });
      else lines.push({ label: collapse(lead), text: body });
    } else if (body) {
      if (awaitingText) previous.text = body;
      else lines.push({ text: body });
    }
  });
  return lines;
}

/**
 * Splits clinical text from the sheet into lines for display. Changes layout only:
 * if the lines do not hold every source character in order, the original text is returned whole.
 */
export function formatClinicalText(
  source: string,
  options: ClinicalTextOptions = {}
): ClinicalLine[] {
  const text = source.trim();
  if (!text) return [];
  const lines = layOut(text, options);
  const shown = lines.map((l) => `${l.marker ?? ''}${l.label ?? ''}${l.text}`).join('');
  return withoutSpace(shown) === withoutSpace(text) ? lines : [{ text }];
}
