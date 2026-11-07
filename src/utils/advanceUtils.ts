import { AdvanceEntry, AdvanceHistory } from '../types/overtime';

/**
 * AVANS yardımcıları — saf fonksiyonlar (depolamaya/React'e dokunmaz).
 *
 * Avanslar `SalarySettings.advanceHistory` içinde, ay anahtarına (YYYY-MM) göre
 * saklanır. Böylece maaş ayarlarıyla BİRLİKTE yedeklenir (JS, klasör ve Drive yedekleri
 * ile native yedekleme zaten ayarların tamamını içerir) ve "Tüm verileri temizle"
 * ayarlarla birlikte onları da siler.
 */

export const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Tek bir avans için üst sınır (hatalı/absürt girişleri engeller). */
export const MAX_ADVANCE_AMOUNT = 1_000_000_000;
/** Bir avans en fazla bu kadar aya bölünebilir (kullanıcı 2–48 arası serbest girer). */
export const MAX_INSTALLMENTS = 48;
const MAX_ADVANCES_PER_MONTH = 500;
const MAX_NOTE_LENGTH = 200;

/** "1.500,50" / "1500.5" / 1500 → 1500.5 ; geçersizse 0. Kuruşa yuvarlar. */
export const parseAdvanceAmount = (input: unknown): number => {
  if (typeof input === 'number') {
    return Number.isFinite(input) ? Math.round(input * 100) / 100 : 0;
  }
  if (typeof input !== 'string') return 0;
  let s = input.trim().replace(/\s/g, '').replace(/₺/g, '');
  if (!s) return 0;
  // Hem "1.500,50" (TR) hem "1,500.50" (EN) hem de "1500,5" biçimini anla:
  // son ayırıcı ondalık, ondan öncekiler binlik ayırıcıdır.
  const commas = (s.match(/,/g) || []).length;
  const dots = (s.match(/\./g) || []).length;
  if (commas + dots > 0) {
    if ((commas > 1 && dots === 0) || (dots > 1 && commas === 0)) {
      // "1.234.567" / "1,234,567": aynı ayırıcı birden çok kez → hepsi binlik ayırıcı.
      s = s.replace(/[.,]/g, '');
    } else {
      // Karışık ("1.500,50") ya da tek ayırıcı ("250,75"/"250.75"): SON ayırıcı ondalıktır
      // (uygulamanın diğer para alanlarıyla aynı davranış), öncekiler binliktir.
      const decimalIdx = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'));
      const intPart = s.slice(0, decimalIdx).replace(/[.,]/g, '');
      const fracPart = s.slice(decimalIdx + 1).replace(/[.,]/g, '');
      s = `${intPart || '0'}.${fracPart}`;
    }
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return 0;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};

/**
 * Taksit sayısını güvenli hâle getirir: 2–48 arası TAM sayı → olduğu gibi (48'den büyükse 48),
 * diğer her şey (yok, 1, ondalık, metin, NaN, negatif) → undefined (yani tek seferlik).
 */
export const normalizeInstallments = (value: unknown): number | undefined => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 2) return undefined;
  return Math.min(value, MAX_INSTALLMENTS);
};

/**
 * Tutar kutusuna yazılan metni temizler (kutunun onChange'inde kullanılır): yalnızca rakam ve
 * TEK bir ondalık ayırıcı kalır (virgül noktaya çevrilir), baştaki gereksiz sıfırlar atılır
 * ("0500" → "500", "00,5" → "0.5"). Boş metin boş kalır — kutu "0" göstermez, ipucu görünür.
 */
export const sanitizeAmountInput = (raw: string): string => {
  let v = String(raw ?? '').replace(/[^0-9.,]/g, '').replace(/,/g, '.');
  const parts = v.split('.');
  if (parts.length > 2) v = parts[0] + '.' + parts.slice(1).join('');
  return v.replace(/^0+(?=\d)/, '');
};

/** Takvimde gerçekten var olan bir YYYY-MM-DD mi? */
const isRealDateKey = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  const m = DATE_KEY_RE.exec(value);
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d;
};

const isValidAdvanceEntry = (e: any): e is AdvanceEntry =>
  !!e && typeof e === 'object' &&
  typeof e.id === 'string' && e.id.length > 0 && e.id.length <= 100 &&
  isRealDateKey(e.date) &&
  typeof e.amount === 'number' && Number.isFinite(e.amount) && e.amount > 0 && e.amount <= MAX_ADVANCE_AMOUNT &&
  (e.note === undefined || typeof e.note === 'string');

/**
 * Dışarıdan gelen (yedek / bozuk kayıt) avans geçmişini güvenli hâle getirir:
 * geçersiz ay anahtarı, geçersiz kayıt, ay anahtarıyla uyuşmayan tarih ve yinelenen
 * id'ler atılır. "__proto__" gibi anahtarlar MONTH_KEY_RE'ye uymadığı için hiç kopyalanmaz.
 */
export const sanitizeAdvanceHistory = (raw: unknown): AdvanceHistory => {
  const out: AdvanceHistory = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const key of Object.keys(raw as Record<string, unknown>)) {
    if (!MONTH_KEY_RE.test(key)) continue;
    const list = (raw as Record<string, unknown>)[key];
    if (!Array.isArray(list)) continue;
    const seen = new Set<string>();
    const clean: AdvanceEntry[] = [];
    for (const item of list) {
      if (!isValidAdvanceEntry(item)) continue;
      if (item.date.slice(0, 7) !== key) continue;
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      const entry: AdvanceEntry = { id: item.id, date: item.date, amount: Math.round(item.amount * 100) / 100 };
      if (typeof item.note === 'string' && item.note.trim()) entry.note = item.note.trim().slice(0, MAX_NOTE_LENGTH);
      const installments = normalizeInstallments((item as AdvanceEntry).installments);
      if (installments) entry.installments = installments;
      clean.push(entry);
      if (clean.length >= MAX_ADVANCES_PER_MONTH) break;
    }
    if (clean.length) out[key] = sortAdvances(clean);
  }
  return out;
};

const sortAdvances = (list: AdvanceEntry[]): AdvanceEntry[] =>
  [...list].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

export const getMonthAdvances = (history: AdvanceHistory | undefined, monthKey: string): AdvanceEntry[] => {
  const list = history?.[monthKey];
  return Array.isArray(list) ? list : [];
};

/** Kuruş hassasiyetiyle toplam (0.1 + 0.2 gibi kayan nokta hatalarını önler). */
export const sumAdvances = (list: AdvanceEntry[]): number =>
  list.reduce((cents, e) => cents + Math.round(e.amount * 100), 0) / 100;

export const createAdvanceId = (): string =>
  `adv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * Yeni avansı ekleyerek YENİ bir geçmiş nesnesi döndürür (girdiyi değiştirmez).
 * Geçersiz kayıt (tutar ≤ 0, bozuk tarih) sessizce reddedilir: null döner.
 */
export const addAdvanceToHistory = (
  history: AdvanceHistory | undefined,
  entry: { id?: string; date: string; amount: number; note?: string; installments?: number },
): AdvanceHistory | null => {
  const amount = Math.round(Number(entry.amount) * 100) / 100;
  if (!isRealDateKey(entry.date) || !(amount > 0) || amount > MAX_ADVANCE_AMOUNT) return null;
  const monthKey = entry.date.slice(0, 7);
  const existing = getMonthAdvances(history, monthKey);
  if (existing.length >= MAX_ADVANCES_PER_MONTH) return null;
  const next: AdvanceEntry = { id: entry.id || createAdvanceId(), date: entry.date, amount };
  if (entry.note && entry.note.trim()) next.note = entry.note.trim().slice(0, MAX_NOTE_LENGTH);
  const installments = normalizeInstallments(entry.installments);
  // Her taksit en az 1 kuruş olmalı (örn. 0,10 ₺ / 48 taksit anlamsız → reddedilir).
  if (installments && !canSplitIntoInstallments(amount, installments)) return null;
  if (installments) next.installments = installments;
  return { ...(history || {}), [monthKey]: sortAdvances([...existing, next]) };
};

/** Avansı siler; ay boş kalırsa anahtarı da kaldırır. */
export const removeAdvanceFromHistory = (
  history: AdvanceHistory | undefined,
  monthKey: string,
  id: string,
): AdvanceHistory => {
  const base = { ...(history || {}) };
  const rest = getMonthAdvances(history, monthKey).filter((e) => e.id !== id);
  if (rest.length) base[monthKey] = rest; else delete base[monthKey];
  return base;
};

// ─── TAKSİT (aylık kesinti) ───────────────────────────────────────────────────────

/** Tutar `count` taksite bölündüğünde her taksit en az 1 kuruş mu? */
export const canSplitIntoInstallments = (amount: number, count: number): boolean =>
  Math.round(amount * 100) >= Math.max(1, Math.floor(count));

/**
 * Taksit giriş kutusu metnini temizler: yalnızca rakam, en fazla 2 hane, baştaki sıfırlar atılır
 * ("0" → boş), 48'den büyük girilirse 48'e çekilir. Boş = taksitsiz (varsayılan).
 */
export const sanitizeInstallmentsInput = (raw: string): string => {
  let digits = String(raw ?? '').replace(/\D/g, '').replace(/^0+/, '').slice(0, 2);
  if (digits && Number(digits) > MAX_INSTALLMENTS) digits = String(MAX_INSTALLMENTS);
  return digits;
};

/** Kutudaki metni taksit sayısına çevirir: boş / "1" / geçersiz → null (taksitsiz); 2–48 → sayı. */
export const parseInstallmentsInput = (text: string): number | null => {
  const n = Number(text);
  if (!text || !Number.isInteger(n) || n < 2) return null;
  return Math.min(n, MAX_INSTALLMENTS);
};

/**
 * Tutarı `count` eşit aylık taksite böler (kuruş hassasiyetiyle). Kuruş farkı İLK
 * taksitlere birer kuruş olarak dağıtılır; böylece toplam her zaman tam tutardır ve
 * taksitler arasında en fazla 1 kuruş fark olur. Örn. 1000 / 6 → 166,67 ×4 + 166,66 ×2.
 */
export const splitIntoInstallments = (amount: number, count: number): number[] => {
  const n = Math.max(1, Math.floor(count));
  const cents = Math.round(amount * 100);
  const base = Math.floor(cents / n);
  const extra = cents - base * n; // 0 … n−1 kuruş
  return Array.from({ length: n }, (_, i) => (base + (i < extra ? 1 : 0)) / 100);
};

/** "2026-03" + (-2) → "2026-01"; yıl geçişlerini doğru yapar. Geçersiz anahtarda ''. */
export const shiftMonthKey = (monthKey: string, delta: number): string => {
  if (!MONTH_KEY_RE.test(monthKey)) return '';
  const [y, m] = monthKey.split('-').map(Number);
  const idx = y * 12 + (m - 1) + delta;
  const ny = Math.floor(idx / 12);
  const nm = idx - ny * 12 + 1;
  return `${String(ny).padStart(4, '0')}-${String(nm).padStart(2, '0')}`;
};

/** Bir ayın maaşından düşecek tek bir avans (veya taksiti). */
export interface AdvanceDue {
  advance: AdvanceEntry;
  /** Avansın alındığı ay (YYYY-MM). */
  originMonthKey: string;
  /** Bu ay kaçıncı taksit (1 tabanlı). Tek seferlik avansta 1. */
  installmentIndex: number;
  /** Toplam taksit sayısı. Tek seferlik avansta 1. */
  installmentCount: number;
  /** BU AY maaştan düşecek tutar. */
  amountDue: number;
  /** Bu aydan SONRA kalan taksit sayısı. */
  remainingCount: number;
  /** Bu aydan SONRA kalan toplam tutar. */
  remainingAmount: number;
}

/**
 * `monthKey` ayında maaştan düşecek tüm avans kesintileri: o ayın tek seferlik avanslarının
 * tamamı + önceki aylarda alınmış taksitli avansların bu aya düşen taksitleri.
 * En fazla MAX_INSTALLMENTS−1 ay geriye bakılır.
 */
export const getAdvanceDuesForMonth = (history: AdvanceHistory | undefined, monthKey: string): AdvanceDue[] => {
  if (!MONTH_KEY_RE.test(monthKey)) return [];
  const dues: AdvanceDue[] = [];
  for (let back = 0; back < MAX_INSTALLMENTS; back++) {
    const originMonthKey = shiftMonthKey(monthKey, -back);
    for (const advance of getMonthAdvances(history, originMonthKey)) {
      const count = normalizeInstallments(advance.installments) ?? 1;
      if (back >= count) continue; // taksitleri bu aydan önce bitmiş
      const parts = splitIntoInstallments(advance.amount, count);
      const remainingCents = parts.slice(back + 1).reduce((c, p) => c + Math.round(p * 100), 0);
      dues.push({
        advance,
        originMonthKey,
        installmentIndex: back + 1,
        installmentCount: count,
        amountDue: parts[back],
        remainingCount: count - back - 1,
        remainingAmount: remainingCents / 100,
      });
    }
  }
  return dues.sort((a, b) => a.advance.date.localeCompare(b.advance.date) || a.advance.id.localeCompare(b.advance.id));
};

/** Kesintilerin kuruş hassasiyetiyle toplamı. */
export const sumAdvanceDues = (dues: AdvanceDue[]): number =>
  dues.reduce((cents, d) => cents + Math.round(d.amountDue * 100), 0) / 100;

/** Net Kazanç kartında her kesinti için bir satır: tarih · tutar [kaçıncı/toplam taksit]. */
export interface AdvanceDueLine {
  id: string;
  /** Avansın ALINDIĞI tarih (YYYY-MM-DD). */
  date: string;
  /** BU AY maaştan düşen tutar (taksitliyse ilgili taksit). */
  amountDue: number;
  /** Bu ay kaçıncı taksit (1 tabanlı). */
  installmentIndex: number;
  /** Toplam taksit sayısı; 1 = taksitsiz (tek seferlik). */
  installmentCount: number;
}

/**
 * Ana ekrandaki ayrıntı listesi için sıralı satırlar: ÖNCE taksitli avanslar, SONRA taksitsizler;
 * her grup kendi içinde alınış tarihine (sonra id'ye) göre. Satır tutarlarının toplamı
 * her zaman `sumAdvanceDues(dues)` ile aynıdır.
 */
export const getAdvanceDueLines = (dues: AdvanceDue[]): AdvanceDueLine[] =>
  dues
    .map((d) => ({
      id: d.advance.id,
      date: d.advance.date,
      amountDue: d.amountDue,
      installmentIndex: d.installmentIndex,
      installmentCount: d.installmentCount,
    }))
    .sort(
      (a, b) =>
        Number(b.installmentCount > 1) - Number(a.installmentCount > 1) ||
        a.date.localeCompare(b.date) ||
        a.id.localeCompare(b.id)
    );

/** "2026-10-29" → "29/10/26" (kısa tarih). Geçersiz girdide girdiyi olduğu gibi döndürür. */
export const formatShortDate = (dateKey: string): string => {
  const m = DATE_KEY_RE.exec(String(dateKey ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1].slice(2)}` : String(dateKey ?? '');
};
