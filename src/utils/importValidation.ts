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

/** Bir kaydın saat/dakika alanları için makul üst sınırlar (bozuk/kötü niyetli dosyaya karşı). */
const MAX_ENTRY_HOURS = 24;
const MAX_ENTRY_MINUTES = 24 * 60;
const MAX_ENTRIES_PER_MONTH = 2000;
const MAX_ID_LENGTH = 200;
const MAX_NOTE_LENGTH = 2000;
const OPTIONAL_BOOL_FIELDS = ['isFullDay', 'isPaid', 'deductFromOvertime', 'workedHalfDay', 'noAllowance'] as const;

/**
 * Tek bir kaydı doğrular ve temizlenmiş bir kopyasını döndürür; "kesinlikle geçersiz"
 * ise null. Kayıt tamamen atılmaz, yalnızca bozuk İSTEĞE BAĞLI alanlar (yanlış türde
 * bayrak/not) düşürülür — böylece küçük bir bozukluk yüzünden geçerli bir mesai kaydı
 * kaybedilmez.
 */
const sanitizeEntry = (entry: any): Record<string, any> | null => {
  if (!isPlainObject(entry)) return null;
  if (typeof entry.id !== 'string' || entry.id.length === 0 || entry.id.length > MAX_ID_LENGTH) return null;
  if (!isRealDateKey(entry.date)) return null;

  const hasHours = typeof entry.hours === 'number';
  const hasTotal = typeof entry.totalHours === 'number';
  if (!hasHours && !hasTotal) return null;
  if (hasHours && (!isFiniteNonNegative(entry.hours) || entry.hours > MAX_ENTRY_HOURS)) return null;
  if (hasTotal && (!isFiniteNonNegative(entry.totalHours) || entry.totalHours > MAX_ENTRY_HOURS)) return null;
  if (entry.minutes !== undefined && (!isFiniteNonNegative(entry.minutes) || entry.minutes > MAX_ENTRY_MINUTES)) return null;

  // Eski kayıtlarda tür olmayabilir (varsayılan: 'overtime'); bilinmeyen tür kabul edilmez.
  if (entry.type !== undefined && entry.type !== 'overtime' && entry.type !== 'leave') return null;

  const clean: Record<string, any> = { ...entry };
  delete clean['__proto__'];
  for (const field of OPTIONAL_BOOL_FIELDS) {
    if (clean[field] !== undefined && typeof clean[field] !== 'boolean') delete clean[field];
  }
  if (clean.note !== undefined) {
    if (typeof clean.note !== 'string') delete clean.note;
    else if (clean.note.length > MAX_NOTE_LENGTH) clean.note = clean.note.slice(0, MAX_NOTE_LENGTH);
  }
  return clean;
};

/**
 * Ay haritasını sıkı kurallarla süzer: geçersiz ay anahtarları ve geçersiz kayıtlar atılır.
 *  - Kayıt, TARİHİNE ait aya yerleştirilir (yedekte yanlış ay anahtarı altında kalmış bir
 *    kayıt atılmaz, doğru aya taşınır; aksi halde aylık toplamlar yanlış çıkardı).
 *  - Aynı ayda tekrar eden id'ler benzersizleştirilir (React anahtar çakışması olmasın).
 *  - Ay başına en fazla MAX_ENTRIES_PER_MONTH kayıt alınır.
 * Dönen nesne normal nesnedir; "__proto__" gibi anahtarlar MONTH_KEY_RE'ye uymadığı için
 * hiç kopyalanmaz.
 */
export const filterImportedMonths = (source: Record<string, any>): Record<string, any[]> => {
  const out: Record<string, any[]> = {};
  const seenIds: Record<string, Set<string>> = {};
  for (const key of Object.keys(source)) {
    if (!MONTH_KEY_RE.test(key)) continue;
    const list = source[key];
    if (!Array.isArray(list)) continue;
    if (!out[key]) out[key] = [];
    for (const raw of list) {
      const entry = sanitizeEntry(raw);
      if (!entry) continue;
      const monthKey = String(entry.date).slice(0, 7); // isRealDateKey sayesinde geçerli YYYY-MM
      if (!out[monthKey]) out[monthKey] = [];
      if (out[monthKey].length >= MAX_ENTRIES_PER_MONTH) continue;
      if (!seenIds[monthKey]) seenIds[monthKey] = new Set<string>();
      const ids = seenIds[monthKey];
      if (ids.has(entry.id)) {
        let n = 2;
        while (ids.has(`${entry.id}-${n}`)) n++;
        entry.id = `${entry.id}-${n}`;
      }
      ids.add(entry.id);
      out[monthKey].push(entry);
    }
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

// ---------------------------------------------------------------------------
// Onay penceresi için yedek özeti
// ---------------------------------------------------------------------------

export interface BackupSummary {
  /** İçinde en az bir kayıt bulunan ay sayısı. */
  months: number;
  /** Geçerli kayıt sayısı. */
  entries: number;
  /** Yedekte ayarlar da var mı? */
  hasSettings: boolean;
}

/**
 * Yedek metnini içe aktarmadan ÖNCE inceler; geçerli bir yedek değilse null döner
 * (importData ile aynı kurallar: yapı + "kayıt var ama hiçbiri geçerli değil" reddi).
 */
export const describeBackup = (dataString: unknown): BackupSummary | null => {
  const parsed = parseBackupPayload(dataString);
  if (!parsed) return null;
  const months = filterImportedMonths(parsed.overtime);
  const entries = countEntries(months);
  if (countEntries(parsed.overtime) > 0 && entries === 0) return null;
  const monthCount = Object.keys(months).filter((k) => months[k].length > 0).length;
  return { months: monthCount, entries, hasSettings: !!parsed.settings };
};

// ---------------------------------------------------------------------------
// Ayarların (settings) doğrulanması
// ---------------------------------------------------------------------------
// Yedekteki ayarlar alan alan kontrol edilir: türü/aralığı yanlış değerler ATILIR (mevcut
// değer korunur), bilinmeyen alanlar alınmaz. Böylece bozuk bir yedek ayarları kalıcı olarak
// bozup uygulamayı açılmaz hâle getiremez. Haciz ve avans geçmişi kendi temizleyicilerinden
// (attachmentUtils / advanceUtils) geçtiği için burada işlenmez.

const INVALID: unique symbol = Symbol('invalid');
type Rule = (value: unknown) => unknown;

const TIME_RE = /^(?:[01]?\d|2[0-4]):[0-5]\d$/;
const SHIFT_TYPES = ['day', 'night', 'morning', 'afternoon'];
const SYSTEM_TYPES = ['2-shift', '3-shift'];

/** Sayı kuralı. Formlardan gelen sayısal metinler ("28075.5") sayıya çevrilir. */
const num = (min: number, max: number, integer = false): Rule => (v) => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max && (!integer || Number.isInteger(n))
    ? n
    : INVALID;
};
const bool: Rule = (v) => (typeof v === 'boolean' ? v : INVALID);
const str = (max: number): Rule => (v) => (typeof v === 'string' && v.length <= max ? v : INVALID);
const oneOf = (...allowed: string[]): Rule => (v) => (typeof v === 'string' && allowed.includes(v) ? v : INVALID);
const time: Rule = (v) => (typeof v === 'string' && TIME_RE.test(v) ? v : INVALID);
const dateOrEmpty: Rule = (v) => (v === '' || isRealDateKey(v) ? v : INVALID);

const money = num(0, 1_000_000);
const salary = num(0, 100_000_000);

const shiftHistoryRule: Rule = (v) => {
  if (!Array.isArray(v)) return INVALID;
  return v
    .slice(0, 500)
    .filter(
      (h) =>
        isPlainObject(h) &&
        isRealDateKey(h.startDate) &&
        SYSTEM_TYPES.includes(h.systemType) &&
        SHIFT_TYPES.includes(h.initialType)
    )
    .map((h) => ({ startDate: h.startDate, systemType: h.systemType, initialType: h.initialType }));
};

const shiftStartTimesRule: Rule = (v) => {
  if (!isPlainObject(v)) return INVALID;
  const out: Record<string, string> = {};
  for (const k of SHIFT_TYPES) {
    const t = v[k];
    if (typeof t === 'string' && TIME_RE.test(t)) out[k] = t;
  }
  return out;
};

const allowanceHistoryRule: Rule = (v) => {
  if (!isPlainObject(v)) return INVALID;
  const out: Record<string, Record<string, number>> = {};
  let count = 0;
  for (const key of Object.keys(v)) {
    if (count >= 5000) break;
    if (!isRealDateKey(key)) continue;
    const e = v[key];
    if (!isPlainObject(e)) continue;
    const meal = money(e.meal);
    const travel = money(e.travel);
    if (meal === INVALID || travel === INVALID) continue;
    const item: Record<string, number> = { meal: meal as number, travel: travel as number };
    if (e.departure !== undefined) {
      const d = money(e.departure);
      if (d !== INVALID) item.departure = d as number;
    }
    if (e.return !== undefined) {
      const r = money(e.return);
      if (r !== INVALID) item.return = r as number;
    }
    out[key] = item;
    count++;
  }
  return out;
};

const SALARY_HISTORY_OPTIONAL: Record<string, Rule> = {
  bonus: salary,
  isSaturdayWork: bool,
  isSaturdayWorkManual: bool,
  shiftSystemEnabled: bool,
  shiftSystemType: oneOf(...SYSTEM_TYPES),
  defaultStartTime: time,
  defaultEndTime: time,
};

const salaryHistoryRule: Rule = (v) => {
  if (!isPlainObject(v)) return INVALID;
  const out: Record<string, Record<string, unknown>> = {};
  for (const key of Object.keys(v)) {
    if (!MONTH_KEY_RE.test(key)) continue;
    const e = v[key];
    if (!isPlainObject(e)) continue;
    const gross = salary(e.monthlyGrossSalary);
    if (gross === INVALID) continue; // brüt maaşı olmayan ay kaydı anlamsız
    const item: Record<string, unknown> = { monthlyGrossSalary: gross };
    for (const field of Object.keys(SALARY_HISTORY_OPTIONAL)) {
      if (e[field] === undefined) continue;
      const r = SALARY_HISTORY_OPTIONAL[field](e[field]);
      if (r !== INVALID) item[field] = r;
    }
    out[key] = item;
  }
  return out;
};

const SETTINGS_RULES: Record<string, Rule> = {
  // Kişisel
  firstName: str(100),
  lastName: str(100),
  employmentStartDate: dateOrEmpty,
  // Maaş
  monthlyGrossSalary: salary,
  bonus: salary,
  monthlyWorkingHours: num(1, 744),
  dailyWorkingHours: num(0.5, 24),
  weekdayMultiplier: num(0, 20),
  saturdayMultiplier: num(0, 20),
  sundayMultiplier: num(0, 20),
  holidayMultiplier: num(0, 20),
  deductBreakTime: bool,
  isSaturdayWork: bool,
  isSaturdayWorkManual: bool,
  hasSalaryAttachment: bool,
  salaryAttachmentRate: num(0, 100),
  hasTES: bool,
  tesRate: num(0, 100),
  dailyMealAllowance: money,
  dailyTravelAllowance: money,
  departureTravelAllowance: money,
  returnTravelAllowance: money,
  allowanceStartDate: dateOrEmpty,
  allowanceHistory: allowanceHistoryRule,
  salaryHistory: salaryHistoryRule,
  // Vardiya
  defaultStartTime: time,
  defaultEndTime: time,
  shiftSystemEnabled: bool,
  shiftSystemType: oneOf(...SYSTEM_TYPES),
  shiftStartDate: dateOrEmpty,
  shiftInitialType: oneOf(...SHIFT_TYPES),
  shiftHistory: shiftHistoryRule,
  shiftStartTimes: shiftStartTimesRule,
  shiftIncludesSunday: bool,
  // Kıdem / ihbar
  severanceCeiling: num(0, 1_000_000_000),
  severanceStampTaxRate: num(0, 100),
  severanceBaseGross: num(0, 1_000_000_000),
  showSeverancePay: bool,
  showMealInExport: bool,
  usedAnnualLeaveDays: num(0, 366),
  noticePayCumulativeBase: num(0, 10_000_000_000),
  // Yedekleme
  autoBackupEnabled: bool,
  autoBackupPeriod: oneOf('daily', 'weekly', 'monthly'),
  lastBackupDate: str(64),
  // Hatırlatıcılar
  salaryReminderEnabled: bool,
  salaryReminderDay: num(1, 31, true),
  salaryReminderTime: time,
  salaryReminderSkipWeekend: bool,
  workEndReminderEnabled: bool,
  workEndReminderMinutesBefore: num(0, 720, true),
  // Vergi
  minimumWageGross: salary,
  taxBracket1Limit: num(0, 100_000_000_000), taxBracket1Rate: num(0, 100),
  taxBracket2Limit: num(0, 100_000_000_000), taxBracket2Rate: num(0, 100),
  taxBracket3Limit: num(0, 100_000_000_000), taxBracket3Rate: num(0, 100),
  taxBracket4Limit: num(0, 100_000_000_000), taxBracket4Rate: num(0, 100),
  taxBracket5Rate: num(0, 100),
  useOfficialRates: bool,
  deductOvertimeTax: bool,
  overtimeTaxFromNet: bool,
  overtimeGrossSalary: num(0, 100_000_000_000),
  sgkEmployeeRate: num(0, 100), unemploymentRate: num(0, 100), stampTaxRate: num(0, 100),
  ratesLastUpdated: dateOrEmpty,
};

/** Kendi temizleyicisi olan (attachmentUtils / advanceUtils) alanlar; burada işlenmez. */
const SELF_SANITIZED_KEYS = new Set(['attachmentHistory', 'advanceHistory']);

export interface SanitizedSettings {
  /** Yalnızca doğrulanmış alanlar. */
  settings: Record<string, unknown>;
  /** Bilinen ama değeri geçersiz olduğu için atılan alanlar. */
  rejectedKeys: string[];
  /** Tanınmadığı için alınmayan alanlar. */
  ignoredKeys: string[];
}

export const sanitizeImportedSettings = (raw: unknown): SanitizedSettings => {
  const result: SanitizedSettings = { settings: {}, rejectedKeys: [], ignoredKeys: [] };
  if (!isPlainObject(raw)) return result;
  for (const key of Object.keys(raw)) {
    if (SELF_SANITIZED_KEYS.has(key)) continue;
    if (!Object.prototype.hasOwnProperty.call(SETTINGS_RULES, key)) {
      result.ignoredKeys.push(key);
      continue;
    }
    const value = SETTINGS_RULES[key](raw[key]);
    if (value === INVALID) result.rejectedKeys.push(key);
    else result.settings[key] = value;
  }
  return result;
};
