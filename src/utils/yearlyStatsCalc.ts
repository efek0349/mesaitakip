import { applyOvertimeDeductions } from './overtimeTaxUtils';
import type { Holiday, MonthlyData, MonthlySalary, SalarySettings } from '../types/overtime';
import { calcTotalHours } from '../types/overtime';
import {
  calculateEffectiveHours,
  calculateMonthlyAllowances,
  calculateWeeklyHoursForSunday,
  getDateKey,
  getMonthKey,
  isSaturdayWorkday,
  parseDate,
  TURKISH_MONTH_ABBR,
} from './dateUtils';
import { getAttachmentForMonth } from './attachmentUtils';
import { getAdvanceDuesForMonth, sumAdvanceDues } from './advanceUtils';
import { YEARLY_LIMIT_HOURS } from '../constants';

/**
 * yearlyStatsCalc — yıllık istatistiklerin TÜM hesabı, React'ten bağımsız saf fonksiyonlar.
 *
 * Neden ayrı dosya? Daha önce yıllık hesap, aylık ekranın (useMonthlyStatsLogic) formüllerinin
 * elle çoğaltılmış hâliydi ve mahsup (ücretsiz izin → fazla mesaiden düşme) kuralı yıllıkta
 * unutulmuştu. Burada kural AYLIK EKRANLA AYNI sırayla uygulanır ve birim testle korunur
 * (bkz. yearlyStatsCalc.test.ts).
 */

// ─── Tipler ────────────────────────────────────────────────────────────────

export interface YearlyHeatCell {
  /** "YYYY-MM-DD" veya yıl dışı dolgu hücresi için null. */
  dateKey: string | null;
  hours: number;
  level: 0 | 1 | 2 | 3 | 4;
  isLeave: boolean;
  isHoliday: boolean;
  /** Arife gibi yarım gün tatil mi? */
  isHalfDayHoliday: boolean;
  /** Tatil adı (varsa) — hücre detayında gösterilir. */
  holidayName?: string;
}

export interface YearlySegment {
  key: string;
  label: string;
  amount: number;
  percent: number;
  color: string;
}

export interface TypeBucket {
  hours: number;
  pay: number;
}

export interface FinancialContext {
  monthlyData: MonthlyData;
  settings: SalarySettings;
  getSalaryForDate: (date: Date) => MonthlySalary;
  getOvertimeRate: (date: Date, isHoliday?: boolean, weeklyHours?: number) => number;
  getHourlyRate: (date?: Date) => number;
  getHoliday: (date: Date) => Holiday | undefined;
}

export interface MonthFinancials {
  month: number;
  /** Maaş + ikramiye (brüt). */
  base: number;
  /** Etkin (mola düşülmüş) toplam fazla mesai saati — mahsup DÜŞÜLMEMİŞ. */
  overtimeHours: number;
  overtimePayGross: number;
  mahsupHours: number;
  mahsupPay: number;
  /** Mahsup düşülmüş net fazla mesai ücreti. */
  overtimePay: number;
  allowance: number;
  paidLeaveValue: number;
  leaveDeduction: number;
  tes: number;
  attachment: number;
  advance: number;
  gross: number;
  deductions: number;
  net: number;
  byType: { normal: TypeBucket; sunday: TypeBucket; holiday: TypeBucket };
}

export interface MonthPoint {
  month: number;
  label: string;
  /** O ayın etkin fazla mesai saati (mahsup öncesi). */
  hours: number;
  net: number;
  tracked: boolean;
}

export interface YearTotals {
  base: number;
  overtimePay: number;
  mahsupPay: number;
  allowance: number;
  paidLeaveValue: number;
  tes: number;
  attachment: number;
  advance: number;
  leaveDeduction: number;
  gross: number;
  deductions: number;
  net: number;
}

export interface HolidayCounts {
  official: number;
  religious: number;
  half: number;
  total: number;
}

export interface YearComputation {
  year: number;
  hasEntries: boolean;
  trackedMonths: number;
  heatmap: YearlyHeatCell[];
  overtimeDays: number;
  /** Tam gün karşılığı izin günü (yarım günlük izinler kesirli sayılır). */
  leaveDays: number;
  holidayCounts: HolidayCounts;
  /** Mahsup düşülmemiş toplam etkin saat. */
  grossHours: number;
  mahsupHours: number;
  /** Aylık ekrandaki yıllık sayaçla (getYearlyTotal) AYNI değer: mahsup düşülmüş, 0'ın altına inmez. */
  usedHours: number;
  months: MonthPoint[];
  totals: YearTotals;
  byType: { normal: TypeBucket; sunday: TypeBucket; holiday: TypeBucket };
  longestStreak: number;
}

export interface LimitInfo {
  limitHours: number;
  usedHours: number;
  remainingHours: number;
  /** 0–100+ (limit aşılırsa 100'ü geçebilir). */
  percent: number;
  isOver: boolean;
  /** Yıl sonu tahmini (yalnızca içinde bulunulan yıl ve yılın ilk ~2 ayından sonra). */
  projectedHours: number | null;
}

export interface YearComparison {
  previousYear: number;
  hoursDeltaPct: number | null;
  netDeltaPct: number | null;
  previousHours: number;
  previousNet: number;
}

// ─── Yardımcılar ───────────────────────────────────────────────────────────

const isLeapYear = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const emptyBucket = (): TypeBucket => ({ hours: 0, pay: 0 });

/** Günlük mesai saatine göre yoğunluk: 0 / <2s / <4s / <6s / 6s+ */
export const heatLevelFor = (hours: number): 0 | 1 | 2 | 3 | 4 => {
  if (hours <= 0) return 0;
  if (hours < 2) return 1;
  if (hours < 4) return 2;
  if (hours < 6) return 3;
  return 4;
};

const isMahsupLeave = (entry: { type: string; isPaid?: boolean; deductFromOvertime?: boolean }) =>
  entry.type === 'leave' && entry.isPaid === false && !!entry.deductFromOvertime;

// ─── Aylık finans (aylık ekranla AYNI formüller) ───────────────────────────

/**
 * Tek bir ayın finansal özeti. Ayda hiç kayıt yoksa null (takip edilmeyen ay).
 * Sıra ve kurallar useMonthlyStatsLogic ile birebir aynıdır:
 *  1) ücretsiz+mahsup izin saatleri fazla mesaiden düşülür: önce hafta içi, sonra Pazar,
 *     sonra tatil mesaisi; artan kısım saatlik ücretle.
 *  2) ücretsiz+mahsupsuz izin maaştan düşer.
 *  3) TES maaş toplamından, haciz TES sonrası kazançtan, avans en sonda düşer.
 */
export function calcMonthFinancials(year: number, month: number, ctx: FinancialContext): MonthFinancials | null {
  const { monthlyData, settings, getSalaryForDate, getOvertimeRate, getHourlyRate, getHoliday } = ctx;
  const monthKey = getMonthKey(new Date(year, month, 1));
  const entries = monthlyData[monthKey];
  if (!entries || entries.length === 0) return null;

  const dailyWorkingHours = Number(settings.dailyWorkingHours) || 9;
  const isSaturdayWork = isSaturdayWorkday(settings);

  const salary = getSalaryForDate(new Date(year, month, 1));
  const baseGross = Number(salary.monthlyGrossSalary) || 0;
  const bonus = Number(salary.bonus) || 0;

  let paidLeaveValue = 0;
  let leaveDeduction = 0;
  let remainingMahsup = 0;

  entries.forEach((entry) => {
    if (entry.type !== 'leave') return;
    const hours = entry.isFullDay ? dailyWorkingHours : calcTotalHours(entry);
    const entryIsPaid = entry.isPaid !== undefined ? entry.isPaid : true;
    const hourlyRate = getHourlyRate(parseDate(entry.date));
    if (entryIsPaid) {
      paidLeaveValue += hours * hourlyRate;
    } else if (entry.deductFromOvertime) {
      remainingMahsup += hours;
    } else {
      leaveDeduction += hours * hourlyRate;
    }
  });

  const byType = { normal: emptyBucket(), sunday: emptyBucket(), holiday: emptyBucket() };
  const rows: { hours: number; rate: number; kind: 'normal' | 'sunday' | 'holiday' }[] = [];
  let overtimeHours = 0;
  let overtimePayGross = 0;

  entries.forEach((entry) => {
    if (entry.type === 'leave') return;
    const entryDate = parseDate(entry.date);
    const isHolidayDate = getHoliday(entryDate) !== undefined;
    const isSunday = entryDate.getDay() === 0;
    const effective = calculateEffectiveHours(calcTotalHours(entry), settings.deductBreakTime);

    let weeklyHours: number | undefined;
    if (isSunday && !isHolidayDate) {
      weeklyHours = calculateWeeklyHoursForSunday(entryDate, monthlyData, isSaturdayWork, dailyWorkingHours);
    }
    const rate = getOvertimeRate(entryDate, isHolidayDate, weeklyHours) || 0;
    const kind = isHolidayDate ? 'holiday' : isSunday ? 'sunday' : 'normal';
    const pay = effective * rate;

    overtimeHours += effective;
    overtimePayGross += pay;
    byType[kind].hours += effective;
    byType[kind].pay += pay;
    rows.push({ hours: effective, rate, kind });
  });

  let mahsupHours = 0;
  let mahsupPay = 0;
  (['normal', 'sunday', 'holiday'] as const).forEach((kind) => {
    rows
      .filter((row) => row.kind === kind)
      .forEach((row) => {
        const deduct = Math.min(row.hours, remainingMahsup);
        if (deduct > 0) {
          mahsupHours += deduct;
          mahsupPay += deduct * row.rate;
          remainingMahsup -= deduct;
        }
      });
  });
  if (remainingMahsup > 0) {
    mahsupHours += remainingMahsup;
    mahsupPay += remainingMahsup * getHourlyRate(new Date(year, month));
  }

  const overtimePay = applyOvertimeDeductions(Math.max(0, overtimePayGross - mahsupPay), baseGross, month, settings);

  const salarySum = baseGross - leaveDeduction + bonus;
  const tes = settings.hasTES ? salarySum * ((Number(settings.tesRate) || 3) / 100) : 0;

  const allowanceData = calculateMonthlyAllowances(year, month, monthlyData, settings, getHoliday, isSaturdayWork);
  const allowance = settings.showMealInExport ? allowanceData.total : 0;

  const beforeAttachment = salarySum - tes + overtimePay + allowance;
  const attachmentEntry = getAttachmentForMonth(settings, monthKey);
  const attachment = attachmentEntry.enabled ? beforeAttachment * (attachmentEntry.rate / 100) : 0;
  const advance = sumAdvanceDues(getAdvanceDuesForMonth(settings.advanceHistory, monthKey));

  const base = baseGross + bonus;
  const gross = base + overtimePay + allowance;
  const deductions = tes + attachment + advance + leaveDeduction;

  return {
    month,
    base,
    overtimeHours,
    overtimePayGross,
    mahsupHours,
    mahsupPay,
    overtimePay,
    allowance,
    paidLeaveValue,
    leaveDeduction,
    tes,
    attachment,
    advance,
    gross,
    deductions,
    net: gross - deductions,
    byType,
  };
}

// ─── Yıllık hesap ──────────────────────────────────────────────────────────

/**
 * Bir yılın tüm istatistiklerini hesaplar. `holidays`, o yıla ait tatil listesidir.
 */
export function computeYearStats(year: number, ctx: FinancialContext, holidays: Holiday[]): YearComputation {
  const { monthlyData, settings } = ctx;
  const dailyWorkingHours = Number(settings.dailyWorkingHours) || 9;
  const prefix = `${year}-`;

  // Gün → etkin saat; izin günleri (kesirli); mahsup saatleri
  const dailyHours = new Map<string, number>();
  const leaveFraction = new Map<string, number>();
  let hasEntries = false;
  let grossHours = 0;
  let mahsupLeaveHours = 0;

  Object.keys(monthlyData).forEach((key) => {
    if (!key.startsWith(prefix)) return;
    monthlyData[key].forEach((entry) => {
      hasEntries = true;
      if (entry.type === 'leave') {
        const hours = entry.isFullDay ? dailyWorkingHours : calcTotalHours(entry);
        const fraction = entry.isFullDay ? 1 : Math.min(1, hours / dailyWorkingHours);
        leaveFraction.set(entry.date, Math.min(1, (leaveFraction.get(entry.date) || 0) + fraction));
        if (isMahsupLeave(entry)) mahsupLeaveHours += hours;
        return;
      }
      const effective = calculateEffectiveHours(calcTotalHours(entry), settings.deductBreakTime);
      grossHours += effective;
      if (effective > 0) dailyHours.set(entry.date, (dailyHours.get(entry.date) || 0) + effective);
    });
  });

  // Tatil günleri (aynı güne birden çok kayıt varsa tam gün olan baskın)
  const holidayByDate = new Map<string, Holiday>();
  holidays.forEach((holiday) => {
    const existing = holidayByDate.get(holiday.date);
    if (!existing || (existing.isHalfDay && !holiday.isHalfDay)) holidayByDate.set(holiday.date, holiday);
  });
  const holidayCounts: HolidayCounts = { official: 0, religious: 0, half: 0, total: holidayByDate.size };
  holidayByDate.forEach((holiday) => {
    if (holiday.isHalfDay) holidayCounts.half += 1;
    else if (holiday.type === 'official') holidayCounts.official += 1;
    else holidayCounts.religious += 1;
  });

  // Isı haritası
  const heatmap: YearlyHeatCell[] = [];
  const leadingBlanks = (new Date(year, 0, 1).getDay() + 6) % 7; // 0 = Pazartesi
  const totalDays = isLeapYear(year) ? 366 : 365;
  const blank = (): YearlyHeatCell => ({
    dateKey: null, hours: 0, level: 0, isLeave: false, isHoliday: false, isHalfDayHoliday: false,
  });
  for (let i = 0; i < leadingBlanks; i += 1) heatmap.push(blank());
  let streak = 0;
  let longestStreak = 0;
  for (let day = 0; day < totalDays; day += 1) {
    const key = getDateKey(new Date(year, 0, 1 + day));
    const hours = dailyHours.get(key) || 0;
    const holiday = holidayByDate.get(key);
    heatmap.push({
      dateKey: key,
      hours,
      level: heatLevelFor(hours),
      isLeave: leaveFraction.has(key),
      isHoliday: !!holiday,
      isHalfDayHoliday: !!holiday?.isHalfDay,
      holidayName: holiday?.name,
    });
    streak = hours > 0 ? streak + 1 : 0;
    if (streak > longestStreak) longestStreak = streak;
  }
  while (heatmap.length % 7 !== 0) heatmap.push(blank());

  // Aylık finans toplamları
  const totals: YearTotals = {
    base: 0, overtimePay: 0, mahsupPay: 0, allowance: 0, paidLeaveValue: 0,
    tes: 0, attachment: 0, advance: 0, leaveDeduction: 0, gross: 0, deductions: 0, net: 0,
  };
  const byType = { normal: emptyBucket(), sunday: emptyBucket(), holiday: emptyBucket() };
  const months: MonthPoint[] = [];
  let trackedMonths = 0;

  for (let month = 0; month < 12; month += 1) {
    const fin = calcMonthFinancials(year, month, ctx);
    let monthHours = 0;
    (monthlyData[getMonthKey(new Date(year, month, 1))] || []).forEach((entry) => {
      if (entry.type === 'leave') return;
      monthHours += calculateEffectiveHours(calcTotalHours(entry), settings.deductBreakTime);
    });
    months.push({ month, label: TURKISH_MONTH_ABBR[month], hours: monthHours, net: fin?.net ?? 0, tracked: !!fin });
    if (!fin) continue;
    trackedMonths += 1;
    totals.base += fin.base;
    totals.overtimePay += fin.overtimePay;
    totals.mahsupPay += fin.mahsupPay;
    totals.allowance += fin.allowance;
    totals.paidLeaveValue += fin.paidLeaveValue;
    totals.tes += fin.tes;
    totals.attachment += fin.attachment;
    totals.advance += fin.advance;
    totals.leaveDeduction += fin.leaveDeduction;
    totals.gross += fin.gross;
    totals.deductions += fin.deductions;
    totals.net += fin.net;
    (['normal', 'sunday', 'holiday'] as const).forEach((kind) => {
      byType[kind].hours += fin.byType[kind].hours;
      byType[kind].pay += fin.byType[kind].pay;
    });
  }

  let leaveDays = 0;
  leaveFraction.forEach((value) => { leaveDays += value; });

  return {
    year,
    hasEntries,
    trackedMonths,
    heatmap,
    overtimeDays: dailyHours.size,
    leaveDays,
    holidayCounts,
    grossHours,
    mahsupHours: mahsupLeaveHours,
    usedHours: Math.max(0, grossHours - mahsupLeaveHours),
    months,
    totals,
    byType,
    longestStreak,
  };
}

// ─── Türetilmiş görünümler ─────────────────────────────────────────────────

/** 270 saatlik yıllık fazla mesai sınırı durumu. */
export function buildLimitInfo(usedHours: number, year: number, today: Date): LimitInfo {
  const limitHours = YEARLY_LIMIT_HOURS;
  let projectedHours: number | null = null;
  if (year === today.getFullYear()) {
    const startOfYear = new Date(year, 0, 1).getTime();
    const elapsedDays = Math.floor((today.getTime() - startOfYear) / 86_400_000) + 1;
    const daysInYear = isLeapYear(year) ? 366 : 365;
    if (elapsedDays >= 60 && usedHours > 0) projectedHours = (usedHours / elapsedDays) * daysInYear;
  }
  return {
    limitHours,
    usedHours,
    remainingHours: Math.max(0, limitHours - usedHours),
    percent: (usedHours / limitHours) * 100,
    isOver: usedHours > limitHours,
    projectedHours,
  };
}

const deltaPct = (current: number, previous: number): number | null =>
  previous > 0 ? ((current - previous) / previous) * 100 : null;

/** Önceki yılla karşılaştırma. Önceki yılda kayıt yoksa null. */
export function buildComparison(current: YearComputation, previous: YearComputation | null): YearComparison | null {
  if (!previous || !previous.hasEntries) return null;
  return {
    previousYear: previous.year,
    previousHours: previous.usedHours,
    previousNet: previous.totals.net,
    hoursDeltaPct: deltaPct(current.usedHours, previous.usedHours),
    netDeltaPct: deltaPct(current.totals.net, previous.totals.net),
  };
}

/** Brüt kazancın dağılımı: dilimlerin toplamı HER ZAMAN brüt tutara eşittir. */
export function buildEarningsSegments(totals: YearTotals): YearlySegment[] {
  const raw = [
    { key: 'overtime', label: 'Fazla Mesai', amount: totals.overtimePay, color: '#2563eb' },
    { key: 'base', label: 'Maaş', amount: totals.base, color: '#60a5fa' },
    { key: 'allowance', label: 'Yol / Yemek', amount: totals.allowance, color: '#34d399' },
  ];
  const kept = raw
    .map((item) => ({ ...item, amount: Math.max(0, item.amount) }))
    .filter((item) => item.amount > 0 || item.key !== 'allowance');
  const sum = kept.reduce((total, item) => total + item.amount, 0);
  return kept.map((item) => ({ ...item, percent: sum > 0 ? (item.amount / sum) * 100 : 0 }));
}

export interface DeductionItem {
  key: string;
  label: string;
  amount: number;
  color: string;
}

export function buildDeductionItems(totals: YearTotals): DeductionItem[] {
  return [
    { key: 'tes', label: 'TES', amount: totals.tes, color: '#f59e0b' },
    { key: 'attachment', label: 'Haciz', amount: totals.attachment, color: '#ef4444' },
    { key: 'advance', label: 'Avans', amount: totals.advance, color: '#8b5cf6' },
    { key: 'leave', label: 'Ücretsiz izin', amount: totals.leaveDeduction, color: '#94a3b8' },
  ].filter((item) => item.amount > 0);
}
