import { describe, it, expect } from 'vitest';
import { formatClinicalText, ClinicalLine, ClinicalTextOptions } from './clinicalText';

const show = (text: string, options?: ClinicalTextOptions) =>
  formatClinicalText(text, options).map((l) =>
    [l.marker && `{${l.marker}}`, l.label && `[${l.label}]`, l.text].filter(Boolean).join(' ')
  );
const characters = (lines: ClinicalLine[]) =>
  lines.map((l) => `${l.marker ?? ''}${l.label ?? ''}${l.text}`).join('').replace(/\s+/g, '');

const DOSAGE = { dosage: true };
const SENTENCES = { sentences: true };

describe('formatClinicalText', () => {
  it('returns nothing for blank text and a single line for simple text', () => {
    expect(formatClinicalText('  ')).toEqual([]);
    expect(show('Hypertension, Angina')).toEqual(['Hypertension, Angina']);
  });

  it('puts list items on their own lines with markers as typed', () => {
    expect(show('Use in adults for: i) Nausea ii) Vomiting iii) Migraine')).toEqual([
      '[Use in adults for:]',
      '{i)} Nausea',
      '{ii)} Vomiting',
      '{iii)} Migraine',
    ]);
    expect(show('i), ii) & iii) 50 - 100 mg daily iv) 5 mg daily')).toEqual([
      '{i), ii) & iii)} 50 - 100 mg daily',
      '{iv)} 5 mg daily',
    ]);
    expect(show('Indication 1: Type 2 diabetes. Indication 2: Heart failure.')).toEqual([
      '[Indication 1:] Type 2 diabetes.',
      '[Indication 2:] Heart failure.',
    ]);
  });

  it('leaves references to list items inside the sentence', () => {
    expect(show('Indication (i) Treatment for Herpes: 200 mg for indication (ii) only', DOSAGE)).toEqual([
      '[Indication (i) Treatment for Herpes:] 200 mg for indication (ii) only',
    ]);
  });

  it('separates dosage labels, including ones without a colon', () => {
    expect(show('Initial dose: 50-100 mg daily. Maintenance: 300-900mg daily (Max: 1 g).', DOSAGE)).toEqual([
      '[Initial dose:] 50-100 mg daily.',
      '[Maintenance:] 300-900mg daily (Max: 1 g).',
    ]);
    expect(show('ADULT: 10 mg. Maintenance: 5 mg. CHILD 0.5 ml/kg once daily', DOSAGE)).toEqual([
      '[ADULT:] 10 mg.',
      '[Maintenance:] 5 mg.',
      'CHILD 0.5 ml/kg once daily',
    ]);
    expect(show('ADULT and CHILD (over 10 years: )10 to 20 mg', DOSAGE)).toEqual([
      '[ADULT and CHILD (over 10 years: )] 10 to 20 mg',
    ]);
  });

  it('keeps a dose frequency with its own dose, not the next age group', () => {
    expect(show('CHILD 1-3 years old: 1mg TDS, 3-5 years old (body weight 15-19kg): 2mg TDS', DOSAGE)).toEqual([
      '[CHILD 1-3 years old:] 1mg TDS,',
      '[3-5 years old (body weight 15-19kg):] 2mg TDS',
    ]);
  });

  it('keeps headings and later advice out of the dose above them', () => {
    expect(show('Nausea Adult: 5 mg bid. Vertigo Adult: 15 mg daily.', DOSAGE)).toEqual([
      'Nausea',
      '[Adult:] 5 mg bid.',
      'Vertigo',
      '[Adult:] 15 mg daily.',
    ]);
    expect(show('Max: 100 mg daily. Not recommended for CHILD below 12 years.', DOSAGE)).toEqual([
      '[Max:] 100 mg daily.',
      'Not recommended for CHILD below 12 years.',
    ]);
  });

  it('splits sentences but not decimals, abbreviations, brackets or comma lists', () => {
    expect(
      show('Asthma, bradycardia, 2nd degree AV block. Give 2.5 mg e.g. Aspirin or St. John wort (eg. Rash. Itch). Pregnancy.', SENTENCES)
    ).toEqual([
      'Asthma, bradycardia, 2nd degree AV block.',
      'Give 2.5 mg e.g. Aspirin or St. John wort (eg. Rash. Itch).',
      'Pregnancy.',
    ]);
    expect(show('Severe hypertension.Patients with ulcers', SENTENCES)).toHaveLength(2);
  });

  it('uses line breaks from the sheet instead of sentence detection', () => {
    expect(show('One. Two.\nThree', SENTENCES)).toEqual(['One. Two.', 'Three']);
    expect(show('Refer to protocol.\nCATATAN: Quota item')).toEqual([
      'Refer to protocol.',
      '[CATATAN:] Quota item',
    ]);
  });

  it('never loses, changes or reorders a character', () => {
    const pieces = [
      'i)', 'ii)', '(iii)', 'a)', '•', '- ', 'ADULT:', 'CHILD', 'Max:', 'Indication 1:', '2.5 mg', '(', ')',
      '.', ';', ',', '\n', 'e.g.', 'NPRA Safety Alert', '6 - 12 years :', 'Common:', '≥200-5,000mg/m2', 'for', 'or',
    ];
    let seed = 7;
    const next = () => (seed = (seed * 16807) % 2147483647);
    for (let run = 0; run < 3000; run++) {
      const text = Array.from({ length: 1 + (next() % 14) }, () => pieces[next() % pieces.length]).join(
        next() % 4 ? ' ' : ''
      );
      for (const options of [{}, DOSAGE, SENTENCES]) {
        expect(characters(formatClinicalText(text, options)), text).toBe(text.replace(/\s+/g, ''));
      }
    }
  });
});
