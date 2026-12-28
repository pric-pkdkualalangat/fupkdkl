import { Sparkles, RefreshCw, X } from 'lucide-react';

export interface PWAUpdatePromptProps {
  isVisible: boolean;
  onUpdate: () => void;
  onDismiss: () => void;
}

export function PWAUpdatePrompt({
  isVisible,
  onUpdate,
  onDismiss,
}: PWAUpdatePromptProps) {
  if (!isVisible) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed top-4 left-1/2 -translate-x-1/2 z-50 max-w-lg w-[92vw] bg-white/95 dark:bg-slate-900/95 border-2 border-brand-500 text-slate-900 dark:text-slate-100 shadow-2xl rounded-2xl p-4 backdrop-blur-md transition-all duration-300 animate-bounce-short"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2.5 bg-brand-500/20 text-brand-600 dark:text-brand-300 rounded-xl shrink-0 mt-0.5 border border-brand-500/40">
            <Sparkles className="size-5 animate-pulse" />
          </div>
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-brand-600 dark:text-brand-300 flex items-center gap-1.5">
              App Update Available
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              A new build of Palmedex is ready. Update now to apply the latest features and fixes.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss app update prompt"
          className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-all active:scale-90 shrink-0"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="mt-3 flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={onDismiss}
          className="px-3 py-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium rounded-lg transition-all active:scale-95"
        >
          Later
        </button>
        <button
          type="button"
          onClick={onUpdate}
          className="flex items-center gap-1.5 px-4 py-1.5 bg-brand-500 hover:bg-brand-400 text-slate-950 font-bold text-xs rounded-xl shadow-md transition-all active:scale-95 cursor-pointer"
        >
          <RefreshCw className="size-3.5" />
          Update App Now
        </button>
      </div>
    </div>
  );
}
