/**
 * Yedekten içe aktarma (importData) için SAF doğrulama yardımcıları.
 *
 * Amaç: yanlış/bozuk bir dosya yüzünden mevcut verinin sessizce silinmesini ve
 * geçersiz değerlerin (NaN, negatif saat, bozuk tarih, bilinmeyen tür) uygulama
 * durumuna girmesini engellemek. Bu dosya depolamaya/React'e dokunmaz; sadece
 * veriyi inceler, bu yüzden bağımsız olarak test edilebilir.
 *
 * NOT: Uygulama açılışındaki veri yükleme yolu bilerek DEĞİŞTİRİLMEDİ — orada
 * sıkı doğrulama, geçerli eski kayıtları yanlışlıkla düşürüp bir sonraki
 * kayıtta kalıcı olarak kaybettirebilirdi. Sıkı kurallar yalnızca dışarıdan
 * gelen (güvenilmeyen) yedek içeriğine uygulanır.
 */

/** Aylık anahtar biçimi: YYYY-MM (bkz. dateUtils.getMonthKey). */
export const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** İçe aktarılacak ham metin için üst sınır (karakter). Aşırı büyük girdiyi reddeder. */
export const MAX_IMPORT_CHARS = 10_000_000;

export const isPlainObject = (value: unknown): value is Record<string, any> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** 2026-02-31 gibi takvimde olmayan tarihleri de reddeder. */
const isRealDateKey = (value: unknown): boolean => {
  if (typeof value !== 'string') return false;
  const m = DATE_KEY_RE.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d;
};

const isFiniteNonNegative = (v: unknown): boolean =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** Tek bir kaydın içe aktarma için "kesinlikle geçersiz" olup olmadığını söyler. */
const isAcceptableEntry = (entry: any): boolean => {
  if (!isPlainObject(entry)) return false;
  if (typeof entry.id !== 'string' || entry.id.length === 0) return false;
  if (!isRealDateKey(entry.date)) return false;

  const hasHours = typeof entry.hours === 'number';
  const hasTotal = typeof entry.totalHours === 'number';
  if (!hasHours && !hasTotal) return false;
  if (hasHours && !isFiniteNonNegative(entry.hours)) return false;
  if (hasTotal && !isFiniteNonNegative(entry.totalHours)) return false;
  if (entry.minutes !== undefined && !isFiniteNonNegative(entry.minutes)) return false;

  // Eski kayıtlarda tür olmayabilir (varsayılan: 'overtime'); bilinmeyen tür kabul edilmez.
  if (entry.type !== undefined && entry.type !== 'overtime' && entry.type !== 'leave') return false;
  return true;
};

/**
 * Ay haritasını sıkı kurallarla süzer: geçersiz ay anahtarları ve geçersiz
 * kayıtlar atılır. Dönen nesne `Object.create(null)` DEĞİL, normal nesnedir;
 * ama "__proto__" gibi anahtarlar MONTH_KEY_RE'ye uymadığı için hiç kopyalanmaz.
 */
export const filterImportedMonths = (source: Record<string, any>): Record<string, any[]> => {
  const out: Record<string, any[]> = {};
  for (const key of Object.keys(source)) {
    if (!MONTH_KEY_RE.test(key)) continue;
    const list = source[key];
    if (!Array.isArray(list)) continue;
    out[key] = list.filter(isAcceptableEntry);
  }
  return out;
};

/** Ay haritasındaki toplam kayıt sayısı (dizi olmayan değerler sayılmaz). */
export const countEntries = (map: Record<string, any>): number => {
  let total = 0;
  for (const key of Object.keys(map)) {
    if (Array.isArray(map[key])) total += map[key].length;
  }
  return total;
};

export interface ParsedBackup {
  /** Ham ay haritası (henüz süzülmemiş). */
  overtime: Record<string, any>;
  /** Varsa ayarlar (düz nesne olduğu doğrulanmış). */
  settings?: Record<string, any>;
}

/**
 * Yedek metnini yapısal olarak çözer. Geçerli bir yedek DEĞİLSE null döner —
 * böylece yanlış bir JSON dosyası "boş veriyle tam geri yükleme" gibi
 * davranıp mevcut tüm kayıtları silemez.
 *
 *  - Sürüm 2 (veya "overtime" alanlı): { version: 2, overtime: {...}, settings?: {...} }
 *  - Eski düz biçim: { "2026-03": [...], ... } (en az bir geçerli ay anahtarı şart)
 */
export const parseBackupPayload = (dataString: unknown): ParsedBackup | null => {
  if (typeof dataString !== 'string') return null;
  if (dataString.length === 0 || dataString.length > MAX_IMPORT_CHARS) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(dataString);
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) return null;

  // Yapılandırılmış biçim: sürüm 2 YA DA "overtime" alanı olan eski varyantlar.
  const isStructured = parsed.version === 2 || isPlainObject(parsed.overtime);
  const overtime = isStructured ? parsed.overtime : parsed;
  if (!isPlainObject(overtime)) return null;

  if (!isStructured) {
    const looksLikeMonthMap = Object.keys(overtime).some(
      (k) => MONTH_KEY_RE.test(k) && Array.isArray(overtime[k])
    );
    if (!looksLikeMonthMap) return null;
  }

  // Yapılandırılmış biçimde "settings" ayrı bir alandır; düz ay haritasında
  // "settings" bir ay anahtarı gibi görünür ve ayar sayılmaz.
  let settings: Record<string, any> | undefined;
  if (isStructured && parsed.settings !== undefined && parsed.settings !== null) {
    if (!isPlainObject(parsed.settings)) return null; // bozuk ayar → hiçbir şeye dokunma
    settings = parsed.settings;
  }

  return { overtime, settings };
};
