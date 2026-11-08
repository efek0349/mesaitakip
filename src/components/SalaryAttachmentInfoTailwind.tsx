import React from 'react';
import { createPortal } from 'react-dom';
import { Info, X, Scale } from 'lucide-react';
import {
  ATTACHMENT_HELP_INTRO,
  ATTACHMENT_HELP_SECTIONS,
  ATTACHMENT_HELP_TITLE,
} from '../utils/attachmentHelpContent';

/**
 * Maaş Haczi satırının yanındaki küçük bilgi (i) butonu ve açtığı açıklama penceresi.
 * Pencere document.body'ye portal edilir: Ayarlar modalının transform/overflow'u yüzünden kırpılmasın.
 */
export const SalaryAttachmentInfoTailwind: React.FC = () => {
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Maaş haczi nasıl çalışır?"
        title="Maaş haczi nasıl çalışır?"
        className="p-1 rounded-full text-blue-500 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 active:scale-90 transition-all"
      >
        <Info size={14} />
      </button>

      {open && createPortal(
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-[100] animate-in fade-in duration-200"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={ATTACHMENT_HELP_TITLE}
            className="bg-white dark:bg-dark-bg rounded-3xl w-full max-w-sm max-h-[85vh] flex flex-col shadow-2xl border border-white/10 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-gray-100 dark:border-gray-800">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-red-50 dark:bg-red-900/30 text-red-500">
                  <Scale size={14} />
                </div>
                <h2 className="text-sm font-black text-gray-800 dark:text-white">{ATTACHMENT_HELP_TITLE}</h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Kapat"
                className="p-1.5 rounded-full text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            <div className="overflow-y-auto p-4 space-y-3">
              <p className="text-[0.6875rem] leading-relaxed font-semibold text-gray-600 dark:text-gray-300 bg-blue-50 dark:bg-blue-900/20 rounded-xl p-2.5">
                {ATTACHMENT_HELP_INTRO}
              </p>
              {ATTACHMENT_HELP_SECTIONS.map((section) => (
                <div key={section.title} className="space-y-0.5">
                  <h3 className="text-[0.6875rem] font-black text-gray-800 dark:text-gray-100">{section.title}</h3>
                  <p className="text-[0.6875rem] leading-relaxed text-gray-500 dark:text-gray-400">{section.body}</p>
                </div>
              ))}
            </div>

            <div className="p-3 border-t border-gray-100 dark:border-gray-800">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-full py-2.5 bg-gradient-to-br from-blue-500 to-indigo-600 text-white rounded-2xl font-black uppercase tracking-widest text-[0.625rem] shadow-md active:scale-95 transition-all"
              >
                Anladım
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
