/**
 * "Kayıtlı veri bulunamadı" bilgilendirme ekranı için ortak sabit ve yardımcılar.
 * (hooks/useEmptyDataNotice.ts ve hooks/useOvertimeData.ts kullanır)
 */

/** Kullanıcı "Anladım"a basınca yazılır; ekran bir daha açılmaz. clearAllData siler. */
export const EMPTY_DATA_NOTICE_DISMISSED_KEY = 'empty-data-notice-dismissed';

/** Hiçbir ayda tek bir kayıt yoksa true. */
export const isMonthlyDataEmpty = (data: Record<string, unknown>): boolean =>
  Object.values(data).every((list) => !Array.isArray(list) || list.length === 0);
