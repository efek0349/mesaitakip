import type { Holiday } from '../types/overtime';

// Uzaktan gelen (GitHub Pages) JSON beslemelerinin doğrulanması. Besleme hesabı ele geçirilirse
// ya da yanlış bir commit atılırsa, mantıksız değerler maaş/vergi hesabına ve arayüze girmesin.

const MAX_HOLIDAYS = 500;
const MAX_NAME_LENGTH = 100;
const MAX_SHORT_NAME_LENGTH = 40;

/** Gerçek bir takvim günü mü? ("2026-02-31" gibi sahte tarihleri reddeder.) */
export const isRealDateKey = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};

/** Tek bir tatil kaydını doğrular ve YALNIZCA bilinen alanlarla temiz bir kopya döndürür; geçersizse null. */
const cleanHoliday = (h: unknown): Holiday | null => {
  if (!h || typeof h !== 'object') return null;
  const o = h as Record<string, unknown>;
  if (!isRealDateKey(o.date)) return null;
  if (typeof o.name !== 'string' || o.name.length === 0 || o.name.length > MAX_NAME_LENGTH) return null;
  if (typeof o.shortName !== 'string' || o.shortName.length > MAX_SHORT_NAME_LENGTH) return null;
  if (o.type !== 'religious' && o.type !== 'official') return null;
  const clean: Holiday = { date: o.date, name: o.name, type: o.type, shortName: o.shortName };
  if (typeof o.isHalfDay === 'boolean') clean.isHalfDay = o.isHalfDay;
  if (typeof o.recurring === 'boolean') clean.recurring = o.recurring;
  return clean;
};

/** Tatil dizisini süzer: dizi değilse boş döner, geçersizleri atar, en fazla MAX_HOLIDAYS kayıt alır. */
export const sanitizeHolidayList = (list: unknown): Holiday[] => {
  if (!Array.isArray(list)) return [];
  const out: Holiday[] = [];
  for (const item of list) {
    const clean = cleanHoliday(item);
    if (clean) out.push(clean);
    if (out.length >= MAX_HOLIDAYS) break;
  }
  return out;
};

const inRange = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

/**
 * rates.json doğrulaması. Aralıklar, rakamlar yıllar içinde artsa da (enflasyon) geçerli kalacak kadar
 * geniş, ama 1e300 gibi saçma değerleri reddedecek kadar dardır.
 *  - asgari ücret ve kıdem tavanı makul TL aralığında
 *  - tam 5 vergi dilimi: limitler KESİN artan, oranlar azalmayan ve %1-%70 arasında
 */
export const isSaneRatesData = (data: unknown): boolean => {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  if (!inRange(d.minimumWageGross, 5_000, 2_000_000)) return false;
  if (!inRange(d.severanceCeiling, 5_000, 20_000_000)) return false;
  if (d.updated !== undefined && !isRealDateKey(d.updated)) return false;
  if (!Array.isArray(d.taxBrackets) || d.taxBrackets.length !== 5) return false;
  let prevLimit = 0;
  let prevRate = 0;
  for (let i = 0; i < 5; i++) {
    const b = d.taxBrackets[i] as Record<string, unknown> | null;
    if (!b || typeof b !== 'object') return false;
    if (!inRange(b.rate, 1, 70) || b.rate < prevRate) return false;
    prevRate = b.rate;
    if (i < 4) {
      if (!inRange(b.limit, 1, 100_000_000_000) || b.limit <= prevLimit) return false;
      prevLimit = b.limit;
    }
  }
  return true;
};
