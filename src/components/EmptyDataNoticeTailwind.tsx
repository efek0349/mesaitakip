import React from 'react';
import { Database, Check } from 'lucide-react';

interface EmptyDataNoticeProps {
  onConfirm: () => void;
}

/**
 * "Kayıtlı veri bulunamadı" bilgilendirme ekranı (Tailwind teması).
 * Kullanıcı yalnızca "Anladım"a basarak kapatabilir; arka plana dokunmak veya
 * Esc kapatmaz, böylece uyarı yanlışlıkla geçilmez.
 */
export const EmptyDataNoticeTailwind: React.FC<EmptyDataNoticeProps> = ({ onConfirm }) => {
  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-[100] backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="empty-data-notice-title"
    >
      <div className="bg-white dark:bg-dark-bg rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden border border-gray-100 dark:border-gray-800">
        <div className="p-5 flex flex-col items-center text-center">
          <div className="p-3 bg-amber-100 dark:bg-amber-900/30 rounded-xl mb-3">
            <Database className="w-7 h-7 text-amber-600 dark:text-amber-400" />
          </div>
          <h2
            id="empty-data-notice-title"
            className="text-lg font-black text-gray-900 dark:text-white uppercase tracking-tight"
          >
            Veri bulunamadı
          </h2>
          <p className="mt-3 text-xs font-bold text-gray-600 dark:text-gray-300 leading-relaxed">
            Bu cihazda kayıtlı mesai verisi yok. Tarayıcı verilerini sildiysen kayıtların da silinmiş olabilir.
          </p>
          <p className="mt-2 text-xs font-bold text-gray-600 dark:text-gray-300 leading-relaxed">
            Yedeğin varsa <span className="text-blue-600 dark:text-blue-400">Veri Yönetimi</span> bölümünden geri yükleyebilirsin.
          </p>
        </div>

        <div className="px-5 pb-5">
          <button
            autoFocus
            onClick={onConfirm}
            className="w-full flex items-center justify-center gap-2 px-6 py-3.5 bg-blue-600 text-white rounded-xl font-black text-xs uppercase tracking-wider active:scale-[0.98] transition-all shadow-lg shadow-blue-600/20"
          >
            <Check className="w-4 h-4" />
            Anladım
          </button>
        </div>
      </div>
    </div>
  );
};
