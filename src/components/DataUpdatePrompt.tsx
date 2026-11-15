import { useState } from 'react';
import { Database, RefreshCw, X } from 'lucide-react';

export interface DataUpdatePromptProps {
  isVisible: boolean;
  version: string | null;
  isStaleCdn?: boolean;
  errorMessage?: string | null;
  onUpdate: () => Promise<void>;
  onDismiss: () => void;
}

/** Non-blocking banner alerting the clinician to published formulary updates. */
export function DataUpdatePrompt({
  isVisible,
  version,
  isStaleCdn = false,
  errorMessage = null,
  onUpdate,
  onDismiss,
}: DataUpdatePromptProps) {
  const [isUpdating, setIsUpdating] = useState<boolean>(false);

  if (!isVisible) return null;

  const handleUpdate = async () => {
    setIsUpdating(true);
    try {
      await onUpdate();
    } finally {
      setIsUpdating(false);
    }
  };

  const buttonLabel = isUpdating
    ? 'Updating Data...'
    : isStaleCdn || errorMessage
      ? 'Retry Update'
      : 'Update Data Now';

  return (
    <div
      role="alert"
      aria-live="polite"
      className="fixed top-4 left-1/2 -translate-x-1/2 z-50 max-w-lg w-[92vw] bg-white/95 dark:bg-slate-900/95 border-2 border-brand-500 text-slate-900 dark:text-slate-100 shadow-2xl rounded-2xl p-4 backdrop-blur-md transition-all duration-300 animate-slide-down"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2.5 bg-brand-500/20 text-brand-600 dark:text-brand-300 rounded-xl shrink-0 mt-0.5 border border-brand-500/40">
            <Database aria-hidden="true" className="size-5 animate-pulse" />
          </div>
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-brand-600 dark:text-brand-300 flex items-center gap-1.5">
              Formulary Data Update Available
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              New medication data {version ? `(v${version})` : ''} is ready. Tap to download latest formulary changes.
            </p>
            {isStaleCdn && (
              <p className="mt-1.5 rounded-lg border border-brand-500/40 bg-brand-500/10 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                Server returned cached formulary data. Please wait a moment and tap Retry Update.
              </p>
            )}
            {errorMessage && (
              <p className="mt-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-xs font-medium text-red-700 dark:text-red-300">
                Update failed: {errorMessage}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss data update notification"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-all active:scale-90 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>

      <div className="mt-3 flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={onDismiss}
          className="min-h-[44px] px-3 py-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium rounded-lg transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
        >
          Later
        </button>
        <button
          type="button"
          onClick={handleUpdate}
          disabled={isUpdating}
          className="min-h-[44px] flex items-center gap-1.5 px-4 py-1.5 bg-brand-600 hover:bg-brand-500 text-white font-bold text-xs rounded-xl shadow-md transition-all active:scale-95 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
        >
          <RefreshCw aria-hidden="true" className={`size-3.5 ${isUpdating ? 'animate-spin' : ''}`} />
          {buttonLabel}
        </button>
      </div>
    </div>
  );
}
