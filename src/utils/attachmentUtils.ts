import { SalaryAttachmentEntry, SalarySettings } from '../types/overtime';

/**
 * Maaş haczi (icra kesintisi) AY BAZLI geçerlidir.
 *
 * `attachmentHistory` anahtarları "YYYY-MM" ay anahtarlarıdır. Bir ay için geçerli
 * değer, o aya EN YAKIN (o ay dahil, öncesindeki) kayıttır — maaş geçmişiyle
 * (salaryHistory) aynı mantık. Böylece haczi bir ayda kaldırmak/değiştirmek yalnızca
 * o aydan SONRAKİ ayları etkiler, geçmiş aylar kayıtlı değerleriyle hesaplanmaya devam eder.
 *
 * İlk değişiklikte, değişiklikten önceki durum BASELINE_KEY altında saklanır; bu sayede
 * hiçbir kaydı olmayan eski aylar da değişiklikten önceki değeri kullanır.
 */
export const ATTACHMENT_BASELINE_KEY = '0000-00';

const DEFAULT_RATE = 25;

const normalize = (enabled: unknown, rate: unknown): SalaryAttachmentEntry => {
  const r = Number(rate);
  return { enabled: !!enabled, rate: r > 0 ? r : DEFAULT_RATE };
};

/** Verilen ay (YYYY-MM) için geçerli haciz durumunu döndürür. */
export const getAttachmentForMonth = (
  settings: Pick<SalarySettings, 'hasSalaryAttachment' | 'salaryAttachmentRate' | 'attachmentHistory'>,
  monthKey: string
): SalaryAttachmentEntry => {
  const history = settings.attachmentHistory;
  if (history) {
    const key = Object.keys(history)
      .filter(k => k <= monthKey)
      .sort()
      .pop();
    if (key) return normalize(history[key].enabled, history[key].rate);
  }
  // Hiç kayıt yoksa (eski veriler) genel ayar geçerlidir.
  return normalize(settings.hasSalaryAttachment, settings.salaryAttachmentRate);
};

/**
 * Settings ekranından kaydedilen haciz değerini `monthKey` ayına yazar.
 * Değer o ayın geçerli değerinden farklı değilse geçmişe dokunmaz (aynı nesneyi döner).
 */
export const applyAttachmentChange = (
  current: Pick<SalarySettings, 'hasSalaryAttachment' | 'salaryAttachmentRate' | 'attachmentHistory'>,
  monthKey: string,
  nextEnabled: boolean,
  nextRate: unknown
): SalarySettings['attachmentHistory'] => {
  const before = getAttachmentForMonth(current, monthKey);
  const after = normalize(nextEnabled, nextRate);
  // Haciz kapalıyken oran alanındaki farklar anlamsız; yalnızca açık/kapalı veya
  // (açıkken) oran değiştiyse yeni kayıt oluştur.
  const changed = before.enabled !== after.enabled || (after.enabled && before.rate !== after.rate);
  if (!changed) return current.attachmentHistory;

  const history = { ...(current.attachmentHistory || {}) };
  if (!history[ATTACHMENT_BASELINE_KEY]) {
    // Değişiklikten ÖNCEKİ durumu en eski aylar için sabitle.
    history[ATTACHMENT_BASELINE_KEY] = normalize(current.hasSalaryAttachment, current.salaryAttachmentRate);
  }
  // Kapatırken oranı koru (tekrar açınca kullanıcının oranı kaybolmasın).
  history[monthKey] = after.enabled ? after : { enabled: false, rate: before.rate };
  return history;
};

export const sanitizeAttachmentHistory = (raw: unknown): SalarySettings['attachmentHistory'] => {
  const out: Record<string, SalaryAttachmentEntry> = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [key, value] of Object.entries(raw as Record<string, any>)) {
      if (/^\d{4}-\d{2}$/.test(key) && value && typeof value === 'object') {
        out[key] = normalize(value.enabled, value.rate);
      }
    }
  }
  return out;
};
