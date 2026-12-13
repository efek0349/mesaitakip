import { useMemo } from 'react';
import { useOvertimeData } from './useOvertimeData';
import { useSalarySettings } from './useSalarySettings';
import { useHolidays } from './useHolidays';
import { useResmiHolidays } from './useResmiHolidays';
import { useDiniHolidays } from './useDiniHolidays';
import {
  buildComparison,
  buildDeductionItems,
  buildEarningsSegments,
  buildLimitInfo,
  computeYearStats,
  type DeductionItem,
  type FinancialContext,
  type LimitInfo,
  type MonthPoint,
  type TypeBucket,
  type YearComparison,
  type YearlyHeatCell,
  type YearlySegment,
} from '../utils/yearlyStatsCalc';

export type { YearlyHeatCell, YearlySegment, LimitInfo, MonthPoint, YearComparison, DeductionItem, TypeBucket };

export interface YearlyDayCount {
  key: string;
  label: string;
  /** İzin günü kesirli olabilir (yarım günlük izin = 0,5). */
  count: number;
  color: string;
}

export interface YearlyTypeSlice {
  key: string;
  label: string;
  hours: number;
  pay: number;
  color: string;
}

export interface YearlyHighlights {
  busiestMonthLabel: string | null;
  busiestMonthHours: number;
  /** Fazla mesai yapılan aylar üzerinden aylık ortalama saat. */
  averageMonthlyHours: number;
  /** Fazla mesai yapılan gün başına ortalama saat. */
  averageHoursPerDay: number;
  longestStreak: number;
}

export interface YearlyStatsData {
  ready: boolean;
  /** Online tatil verisi hâlâ güncelleniyor (sayılar küçük bir değişim gösterebilir). */
  holidaysLoading: boolean;
  year: number;
  /** Kayıtlı veri bulunan yıllar (azalan). Yıl seçici aralığını genişletmek için. */
  dataYears: number[];
  /** Seçili yılda en az bir kayıt var mı? */
  hasEntries: boolean;
  /** Mahsup düşülmüş toplam fazla mesai saati (aylık ekrandaki yıllık sayaçla aynı). */
  totalOvertimeHours: number;
  totalOvertimeDays: number;
  totalLeaveDays: number;
  totalHolidays: number;
  heatmap: YearlyHeatCell[];
  limit: LimitInfo;
  months: MonthPoint[];
  highlights: YearlyHighlights;
  typeBreakdown: YearlyTypeSlice[];
  comparison: YearComparison | null;
  earnings: YearlySegment[];
  grossEarnings: number;
  totalDeductions: number;
  netEarnings: number;
  paidLeaveValue: number;
  deductionItems: DeductionItem[];
  deductionBreakdown: { tes: number; attachment: number; advance: number; leave: number };
  dayCounts: YearlyDayCount[];
}

/**
 * useYearlyStatsLogic — yıllık istatistik ekranının veri katmanı.
 *
 * Hesabın kendisi `utils/yearlyStatsCalc.ts` içindeki saf fonksiyonlardadır; bu hook yalnızca
 * uygulama state'ini (kayıtlar, maaş ayarları, tatiller) o fonksiyonlara bağlar. Tema-bağımsızdır:
 * görsel katman (YearlyStatsTailwind / YearlyStatsWin95) çıktıyı tüketir.
 */
export function useYearlyStatsLogic(year: number): YearlyStatsData {
  const { monthlyData, isLoaded: dataLoaded } = useOvertimeData();
  const { settings, isLoaded: salaryLoaded, getOvertimeRate, getHourlyRate, getSalaryForDate } = useSalarySettings();
  const { getHoliday, getHolidaysForYear } = useHolidays(year, true);
  const { loading: resmiLoading } = useResmiHolidays();
  const { loading: diniLoading } = useDiniHolidays();

  const dataYears = useMemo(() => {
    const set = new Set<number>();
    Object.keys(monthlyData).forEach((key) => {
      const value = Number(key.slice(0, 4));
      if (Number.isFinite(value) && value > 1970) set.add(value);
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [monthlyData]);

  const computed = useMemo(() => {
    const ctx: FinancialContext = { monthlyData, settings, getSalaryForDate, getOvertimeRate, getHourlyRate, getHoliday };
    const current = computeYearStats(year, ctx, getHolidaysForYear(year));
    // Önceki yıl yalnızca tatil verisi varsa karşılaştırılır (tatil yoksa mesai çarpanları yanlış çıkar).
    const previousHolidays = getHolidaysForYear(year - 1);
    const previous = previousHolidays.length > 0 ? computeYearStats(year - 1, ctx, previousHolidays) : null;
    return { current, comparison: buildComparison(current, previous) };
  }, [year, monthlyData, settings, getSalaryForDate, getOvertimeRate, getHourlyRate, getHoliday, getHolidaysForYear]);

  const { current, comparison } = computed;

  const limit = useMemo(() => buildLimitInfo(current.usedHours, year, new Date()), [current.usedHours, year]);
  const earnings = useMemo(() => buildEarningsSegments(current.totals), [current.totals]);
  const deductionItems = useMemo(() => buildDeductionItems(current.totals), [current.totals]);

  const highlights = useMemo<YearlyHighlights>(() => {
    let busiest: MonthPoint | null = null;
    for (const point of current.months) {
      if (point.hours > 0 && (busiest === null || point.hours > busiest.hours)) busiest = point;
    }
    const activeMonths = current.months.filter((point) => point.hours > 0).length;
    return {
      busiestMonthLabel: busiest ? busiest.label : null,
      busiestMonthHours: busiest ? busiest.hours : 0,
      averageMonthlyHours: activeMonths > 0 ? current.grossHours / activeMonths : 0,
      averageHoursPerDay: current.overtimeDays > 0 ? current.grossHours / current.overtimeDays : 0,
      longestStreak: current.longestStreak,
    };
  }, [current]);

  const typeBreakdown = useMemo<YearlyTypeSlice[]>(
    () => [
      { key: 'normal', label: 'Hafta içi / Cmt', ...current.byType.normal, color: '#60a5fa' },
      { key: 'sunday', label: 'Pazar', ...current.byType.sunday, color: '#2563eb' },
      { key: 'holiday', label: 'Resmi tatil', ...current.byType.holiday, color: '#f59e0b' },
    ],
    [current.byType],
  );

  const dayCounts = useMemo<YearlyDayCount[]>(
    () => [
      { key: 'overtime', label: 'Fazla Mesai Günü', count: current.overtimeDays, color: 'linear-gradient(90deg,#60a5fa,#2563eb)' },
      { key: 'leave', label: 'İzin Günü', count: current.leaveDays, color: 'linear-gradient(90deg,#a5b4fc,#6366f1)' },
      { key: 'official', label: 'Resmi Tatil', count: current.holidayCounts.official, color: 'linear-gradient(90deg,#fcd34d,#f59e0b)' },
      { key: 'religious', label: 'Dini Bayram', count: current.holidayCounts.religious, color: 'linear-gradient(90deg,#6ee7b7,#10b981)' },
      { key: 'half', label: 'Arife (Yarım Gün)', count: current.holidayCounts.half, color: 'linear-gradient(90deg,#fda4af,#f43f5e)' },
    ],
    [current],
  );

  return {
    ready: dataLoaded && salaryLoaded,
    holidaysLoading: resmiLoading || diniLoading,
    year,
    dataYears,
    hasEntries: current.hasEntries,
    totalOvertimeHours: current.usedHours,
    totalOvertimeDays: current.overtimeDays,
    totalLeaveDays: current.leaveDays,
    totalHolidays: current.holidayCounts.total,
    heatmap: current.heatmap,
    limit,
    months: current.months,
    highlights,
    typeBreakdown,
    comparison,
    earnings,
    grossEarnings: current.totals.gross,
    totalDeductions: current.totals.deductions,
    netEarnings: current.totals.net,
    paidLeaveValue: current.totals.paidLeaveValue,
    deductionItems,
    deductionBreakdown: {
      tes: current.totals.tes,
      attachment: current.totals.attachment,
      advance: current.totals.advance,
      leave: current.totals.leaveDeduction,
    },
    dayCounts,
  };
}
