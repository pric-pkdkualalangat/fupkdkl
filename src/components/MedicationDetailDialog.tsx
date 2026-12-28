import { useEffect, useRef, type ReactNode } from 'react';
import {
  X,
  ShieldAlert,
  FileText,
  AlertTriangle,
  Activity,
  CheckCircle2,
  Stethoscope,
  Info,
  Bookmark,
  ShieldCheck,
  BookOpen,
  ExternalLink,
} from 'lucide-react';
import { Medication } from '../types/formulary';
import { ClinicalText } from './ClinicalText';
import { Quest3Link } from './Quest3Link';
import { isNoneRestriction } from '../utils/restrictionUtils';
import {
  isAntibioticMedication,
  getRelatedNagPathways,
} from '../utils/antibioticClassifier';
import { MOH_NAG_SECTION_C_URL } from '../data/nagSectionC';

export interface MedicationDetailDialogProps {
  medication: Medication | null;
  isOpen: boolean;
  onClose: () => void;
}

export function MedicationDetailDialog({
  medication,
  isOpen,
  onClose,
}: MedicationDetailDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
        document.body.style.overflow = 'hidden';
      }
    } else {
      if (dialog.open) {
        dialog.close();
        document.body.style.overflow = '';
      }
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleNativeClose = () => {
      document.body.style.overflow = '';
      onClose();
    };

    dialog.addEventListener('close', handleNativeClose);
    return () => {
      dialog.removeEventListener('close', handleNativeClose);
    };
  }, [onClose]);

  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target === dialogRef.current) {
      onClose();
    }
  };

  if (!medication) return null;

  const {
    name,
    isQuota,
    prescriberCategory,
    malBrands,
    fukkmSystemGroup,
    mdc,
    neml,
    methodOfPurchase,
    indications,
    dosage,
    adverseReaction,
    contraindications,
    interactions,
    precautions,
    prescribingRestrictions,
  } = medication;

  const hasNoRestriction =
    Boolean(prescribingRestrictions) && !isQuota && isNoneRestriction(prescribingRestrictions);

  const sections: DetailSection[] = [];
  if (prescribingRestrictions && !hasNoRestriction) {
    sections.push({
      id: 'restrictions',
      link: 'Restrictions',
      title: 'Prescribing Restrictions / Quota Control',
      icon: <ShieldAlert className="size-4 text-amber-500" aria-hidden="true" />,
      tone: 'warning',
      content: <ClinicalText text={prescribingRestrictions} tone="warning" />,
    });
  }
  if (indications) {
    sections.push({
      id: 'indications',
      link: 'Indications',
      title: 'Clinical Indications',
      icon: <Stethoscope className="size-4 text-brand-500" aria-hidden="true" />,
      content: <ClinicalText text={indications} />,
    });
  }
  if (dosage) {
    sections.push({
      id: 'dosage',
      link: 'Dosage',
      title: 'Dosage & Administration',
      icon: <Activity className="size-4 text-emerald-500" aria-hidden="true" />,
      content: <ClinicalText text={dosage} dosage />,
    });
  }
  if (contraindications) {
    sections.push({
      id: 'contraindications',
      link: 'Contraindications',
      title: 'Contraindications',
      icon: <X className="size-4 text-red-500" aria-hidden="true" />,
      content: <ClinicalText text={contraindications} sentences />,
    });
  }
  if (precautions) {
    sections.push({
      id: 'precautions',
      link: 'Precautions',
      title: 'Precautions',
      icon: <CheckCircle2 className="size-4 text-purple-500" aria-hidden="true" />,
      content: <ClinicalText text={precautions} sentences />,
    });
  }
  if (interactions) {
    sections.push({
      id: 'interactions',
      link: 'Interactions',
      title: 'Drug Interactions',
      icon: <Info className="size-4 text-sky-500" aria-hidden="true" />,
      content: <ClinicalText text={interactions} sentences />,
    });
  }
  if (adverseReaction) {
    sections.push({
      id: 'adverse-reactions',
      link: 'Adverse reactions',
      title: 'Adverse Reactions',
      icon: <AlertTriangle className="size-4 text-rose-500" aria-hidden="true" />,
      content: <ClinicalText text={adverseReaction} sentences />,
    });
  }
  if (isAntibioticMedication(medication)) {
    sections.push({
      id: 'antibiotic-guideline',
      link: 'NAG',
      title: 'National Antibiotic Guideline (NAG)',
      icon: <ShieldCheck className="size-4 text-emerald-500" aria-hidden="true" />,
      content: <AntibioticGuideline medication={medication} />,
    });
  }
  sections.push({
    id: 'registration',
    link: 'MAL / Brands',
    title: 'MAL Registration & Brands',
    icon: <FileText className="size-4 text-brand-500" aria-hidden="true" />,
    content: (
      <div className="space-y-3 text-sm">
        <Quest3Link malString={malBrands} />
        <dl className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-200 dark:border-slate-700/40">
          <div>
            <dt className="text-slate-600 dark:text-slate-400">NEML Status</dt>
            <dd className="font-semibold">{neml || 'N/A'}</dd>
          </div>
          <div>
            <dt className="text-slate-600 dark:text-slate-400">Method of Purchase</dt>
            <dd className="font-semibold">{methodOfPurchase || 'N/A'}</dd>
          </div>
        </dl>
      </div>
    ),
  });

  const jumpTo = (id: string) => {
    const heading = contentRef.current?.querySelector<HTMLElement>(`#medication-${id}`);
    heading?.scrollIntoView({ block: 'start' });
    heading?.focus({ preventScroll: true });
  };

  return (
    <dialog
      ref={dialogRef}
      onClick={handleBackdropClick}
      aria-labelledby="dialog-title"
      className="fixed inset-0 m-auto z-50 w-[92vw] max-w-2xl h-auto max-h-[85vh] flex flex-col p-0 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 shadow-2xl backdrop:bg-slate-950/80 backdrop:backdrop-blur-sm overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-start justify-between p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/90 shrink-0">
        <div className="space-y-1.5 pr-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="dialog-title"
              className={`text-lg sm:text-xl font-bold text-balance ${
                isQuota
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-brand-600 dark:text-brand-400'
              }`}
            >
              {name}
            </h2>
            {isQuota && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-amber-500 text-slate-950 border border-amber-400 shadow-sm">
                <ShieldAlert className="size-3.5 text-slate-950" />
                PKD Quota Control
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            {prescriberCategory && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                <Bookmark className="size-3 mr-1 text-brand-500" />
                Category {prescriberCategory}
              </span>
            )}
            {fukkmSystemGroup && (
              <span className="bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md text-slate-700 dark:text-slate-300">
                {fukkmSystemGroup}
              </span>
            )}
            {mdc && (
              <span className="bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md font-mono tabular-nums text-slate-600 dark:text-slate-400">
                MDC: {mdc}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close medication details"
          className="text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-all active:scale-95 shrink-0"
        >
          <X className="size-5" />
        </button>
      </div>

      {/* Jump links stay visible because only the content below scrolls */}
      <nav
        aria-label="Jump to section"
        className="shrink-0 overflow-x-auto border-b border-slate-200 dark:border-slate-800"
      >
        <ul className="flex w-max gap-1 px-3">
          {sections.map((section) => (
            <li key={section.id}>
              <button
                type="button"
                onClick={() => jumpTo(section.id)}
                className="min-h-[44px] px-2.5 text-sm font-semibold whitespace-nowrap text-brand-700 dark:text-brand-300 hover:text-brand-800 dark:hover:text-brand-200 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500 cursor-pointer"
              >
                {section.link}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {/* Scrollable Content Body */}
      <div
        ref={contentRef}
        className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-6"
        data-tour="medication-detail-content"
      >
        {hasNoRestriction && (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Prescribing restrictions:{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {prescribingRestrictions}
            </span>
          </p>
        )}
        {sections.map((section) => (
          <Section key={section.id} {...section} />
        ))}
      </div>

      {/* Footer */}
      <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/90 flex justify-end shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="px-5 py-2 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 rounded-xl text-sm font-semibold transition-all active:scale-95 cursor-pointer shadow-sm"
        >
          Close
        </button>
      </div>
    </dialog>
  );
}

interface DetailSection {
  id: string;
  /** Short name used in the jump links. */
  link: string;
  title: string;
  icon: ReactNode;
  tone?: 'warning';
  content: ReactNode;
}

function Section({ id, title, icon, tone, content }: DetailSection) {
  const headingId = `medication-${id}`;
  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <h3
        id={headingId}
        tabIndex={-1}
        className={`scroll-mt-4 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 focus:outline-none ${
          tone ? 'text-amber-700 dark:text-amber-400' : 'text-slate-600 dark:text-slate-400'
        }`}
      >
        {icon}
        {title}
      </h3>
      <div
        className={`border rounded-xl p-4 ${
          tone
            ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/50'
            : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700/40'
        }`}
      >
        {content}
      </div>
    </section>
  );
}

function AntibioticGuideline({ medication }: { medication: Medication }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="font-semibold">Section C: Primary Care</p>
      <ul className="flex flex-wrap gap-1.5">
        {getRelatedNagPathways(medication).map((pathway) => (
          <li
            key={pathway.code}
            title={pathway.description}
            className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
          >
            <strong className="text-emerald-700 dark:text-emerald-400">{pathway.code}:</strong>{' '}
            <span>{pathway.title}</span>
          </li>
        ))}
      </ul>
      <a
        href={MOH_NAG_SECTION_C_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Open MOH Section C Clinical Pathways in Primary Care Guideline"
        className="inline-flex items-center gap-1.5 min-h-[44px] font-semibold text-emerald-700 dark:text-emerald-400 underline underline-offset-4"
      >
        <BookOpen className="size-4" aria-hidden="true" />
        Open MOH Section C Clinical Pathways
        <ExternalLink className="size-3.5" aria-hidden="true" />
      </a>
    </div>
  );
}
