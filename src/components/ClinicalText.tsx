import { formatClinicalText, ClinicalTextOptions } from '../utils/clinicalText';

export interface ClinicalTextProps extends ClinicalTextOptions {
  text: string;
  /** Amber styling for restrictions and quota notes. */
  tone?: 'default' | 'warning';
}

/** Shows clinical text from the sheet with lists, labels and sentences on their own lines. */
export function ClinicalText({ text, tone = 'default', dosage, sentences }: ClinicalTextProps) {
  const lines = formatClinicalText(text, { dosage, sentences });
  const warning = tone === 'warning';
  const accent = warning
    ? 'text-amber-800 dark:text-amber-300'
    : 'text-brand-700 dark:text-brand-300';
  const body = warning
    ? 'text-amber-950 dark:text-amber-100'
    : 'text-slate-800 dark:text-slate-200';
  const isBulleted = (line: (typeof lines)[number]) =>
    Boolean(sentences) && lines.length > 1 && !line.marker && !line.label;

  return (
    <div className={`space-y-3 text-base leading-relaxed text-pretty break-words ${body}`}>
      {lines.map((line, index) => (
        <div key={index} className={line.marker || isBulleted(line) ? 'flex gap-2.5' : undefined}>
          {line.marker && (
            <span className={`shrink-0 min-w-6 font-semibold tabular-nums ${accent}`}>
              {line.marker}
            </span>
          )}
          {isBulleted(line) && (
            <span
              aria-hidden="true"
              className="shrink-0 mt-[0.65em] size-1.5 rounded-full bg-slate-400 dark:bg-slate-500"
            />
          )}
          <div className="min-w-0">
            {line.label && <strong className={`block font-semibold ${accent}`}>{line.label}</strong>}
            {line.text}
          </div>
        </div>
      ))}
    </div>
  );
}
