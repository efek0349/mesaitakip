import { describe, expect, it } from 'vitest';
import type { Holiday, MonthlyData, OvertimeEntry, SalarySettings } from '../types/overtime';
import {
  buildComparison,
  buildEarningsSegments,
  buildLimitInfo,
  calcMonthFinancials,
  computeYearStats,
  type FinancialContext,
} from './yearlyStatsCalc';

// Aylık maaş 22.500 / 225 saat → saatlik 100 ₺. Hafta içi çarpanı 1,5 → fazla mesai 150 ₺/s.
const baseSettings = {
  monthlyGrossSalary: 22500,
  bonus: 0,
  monthlyWorkingHours: 225,
  dailyWorkingHours: 9,
  weekdayMultiplier: 1.5,
  saturdayMultiplier: 1.5,
  sundayMultiplier: 2,
  holidayMultiplier: 2,
  deductBreakTime: false,
  isSaturdayWork: false,
  isSaturdayWorkManual: true,
  hasTES: false,
  tesRate: 3,
  showMealInExport: false,
  hasSalaryAttachment: false,
  salaryAttachmentRate: 0,
} as unknown as SalarySettings;

const overtime = (date: string, hours: number): OvertimeEntry => ({
  id: `o-${date}`, date, hours, minutes: 0, type: 'overtime',
});
const leave = (date: string, extra: Partial<OvertimeEntry>): OvertimeEntry => ({
  id: `l-${date}`, date, hours: 0, minutes: 0, type: 'leave', ...extra,
});

const makeCtx = (
  monthlyData: MonthlyData,
  settings: SalarySettings = baseSettings,
  holidays: Holiday[] = [],
): FinancialContext => {
  const byDate = new Map(holidays.map((h) => [h.date, h]));
  const getHourlyRate = () => Number(settings.monthlyGrossSalary) / Number(settings.monthlyWorkingHours);
  return {
    monthlyData,
    settings,
    getSalaryForDate: () => ({ monthlyGrossSalary: settings.monthlyGrossSalary, bonus: settings.bonus } as never),
    getHourlyRate,
    getOvertimeRate: (date, isHoliday = false) => {
      let multiplier = settings.weekdayMultiplier;
      if (isHoliday) multiplier = settings.holidayMultiplier;
      else if (date.getDay() === 0) multiplier = settings.sundayMultiplier;
      else if (date.getDay() === 6) multiplier = settings.saturdayMultiplier;
      return getHourlyRate() * multiplier;
    },
    getHoliday: (date) => {
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      return byDate.get(key);
    },
  };
};

describe('calcMonthFinancials', () => {
  it('takip edilmeyen ay için null döner', () => {
    expect(calcMonthFinancials(2026, 2, makeCtx({}))).toBeNull();
  });

  it('mahsupsuz basit ay: net = maaş + fazla mesai', () => {
    const fin = calcMonthFinancials(2026, 2, makeCtx({ '2026-03': [overtime('2026-03-10', 4)] }))!;
    expect(fin.overtimePay).toBe(600); // 4 s × 150
    expect(fin.gross).toBe(23100);
    expect(fin.net).toBe(23100);
  });

  it('mahsup: ücretsiz izin saatleri fazla mesai ücretinden düşer (yıllıkta eskiden unutuluyordu)', () => {
    const fin = calcMonthFinancials(
      2026, 2,
      makeCtx({
        '2026-03': [
          overtime('2026-03-10', 5),
          leave('2026-03-12', { hours: 3, isFullDay: false, isPaid: false, deductFromOvertime: true }),
        ],
      }),
    )!;
    expect(fin.mahsupHours).toBe(3);
    expect(fin.mahsupPay).toBe(450);
    expect(fin.overtimePay).toBe(300); // 750 − 450
    expect(fin.leaveDeduction).toBe(0); // maaştan ayrıca DÜŞMEZ
  });

  it('mahsup sırası: önce hafta içi, sonra Pazar (daha pahalı saatler korunur)', () => {
    // 10 Mart Salı 2 s (150 ₺/s), 8 Mart Pazar 2 s (200 ₺/s), mahsup 3 s
    const fin = calcMonthFinancials(
      2026, 2,
      makeCtx({
        '2026-03': [
          overtime('2026-03-10', 2),
          overtime('2026-03-08', 2),
          leave('2026-03-12', { hours: 3, isFullDay: false, isPaid: false, deductFromOvertime: true }),
        ],
      }),
    )!;
    expect(fin.mahsupHours).toBe(3);
    expect(fin.mahsupPay).toBe(2 * 150 + 1 * 200);
  });

  it('mahsup mesaiyi aşarsa kalan saatlik ücretle düşer ve fazla mesai 0\'ın altına inmez', () => {
    const fin = calcMonthFinancials(
      2026, 2,
      makeCtx({
        '2026-03': [
          overtime('2026-03-10', 1),
          leave('2026-03-12', { hours: 3, isFullDay: false, isPaid: false, deductFromOvertime: true }),
        ],
      }),
    )!;
    expect(fin.mahsupHours).toBe(3);
    expect(fin.mahsupPay).toBe(150 + 2 * 100);
    expect(fin.overtimePay).toBe(0);
  });

  it('mahsupsuz ücretsiz izin maaştan düşer, TES düşülmüş maaş üzerinden hesaplanır', () => {
    const settings = { ...baseSettings, hasTES: true } as SalarySettings;
    const fin = calcMonthFinancials(
      2026, 2,
      makeCtx({ '2026-03': [leave('2026-03-12', { isFullDay: true, isPaid: false })] }, settings),
    )!;
    expect(fin.leaveDeduction).toBe(900); // 9 s × 100
    expect(fin.tes).toBeCloseTo((22500 - 900) * 0.03, 6);
    expect(fin.net).toBeCloseTo(22500 - 900 - fin.tes, 6);
  });

  it('ücretli izin kesinti oluşturmaz, yalnızca bilgi değeri üretir', () => {
    const fin = calcMonthFinancials(
      2026, 2,
      makeCtx({ '2026-03': [leave('2026-03-12', { isFullDay: true, isPaid: true })] }),
    )!;
    expect(fin.paidLeaveValue).toBe(900);
    expect(fin.deductions).toBe(0);
  });
});

describe('computeYearStats', () => {
  const data: MonthlyData = {
    '2026-03': [
      overtime('2026-03-10', 5),
      leave('2026-03-12', { hours: 3, isFullDay: false, isPaid: false, deductFromOvertime: true }),
    ],
    '2026-05': [overtime('2026-05-05', 4), leave('2026-05-06', { isFullDay: true, isPaid: true })],
  };

  it('yıllık net = aylık netlerin toplamı', () => {
    const ctx = makeCtx(data);
    const year = computeYearStats(2026, ctx, []);
    const sum = [2, 4].reduce((acc, m) => acc + calcMonthFinancials(2026, m, ctx)!.net, 0);
    expect(year.totals.net).toBeCloseTo(sum, 6);
    expect(year.trackedMonths).toBe(2);
  });

  it('yıllık saat sayacı mahsup düşülmüş (aylık ekrandaki getYearlyTotal ile aynı mantık)', () => {
    const year = computeYearStats(2026, makeCtx(data), []);
    expect(year.grossHours).toBe(9);
    expect(year.mahsupHours).toBe(3);
    expect(year.usedHours).toBe(6);
  });

  it('pasta dilimlerinin toplamı brüt tutara eşittir', () => {
    const year = computeYearStats(2026, makeCtx(data), []);
    const segments = buildEarningsSegments(year.totals);
    const sum = segments.reduce((acc, s) => acc + s.amount, 0);
    expect(sum).toBeCloseTo(year.totals.gross, 6);
    expect(segments.reduce((acc, s) => acc + s.percent, 0)).toBeCloseTo(100, 6);
  });

  it('yarım günlük izin 0,5 gün sayılır, tam gün 1', () => {
    const year = computeYearStats(
      2026,
      makeCtx({
        '2026-03': [
          leave('2026-03-12', { hours: 4, minutes: 30, isFullDay: false, isPaid: true }),
          leave('2026-03-13', { isFullDay: true, isPaid: true }),
        ],
      }),
      [],
    );
    expect(year.leaveDays).toBeCloseTo(1.5, 6);
  });

  it('tatiller türüne göre sayılır; arife yarım gün ayrı tutulur', () => {
    const holidays: Holiday[] = [
      { date: '2026-04-23', name: 'Ulusal Egemenlik', type: 'official', shortName: '23 Nis' },
      { date: '2026-03-19', name: 'Ramazan Bayramı Arifesi', type: 'religious', shortName: 'Arife', isHalfDay: true },
      { date: '2026-03-20', name: 'Ramazan Bayramı 1. Gün', type: 'religious', shortName: 'Ramazan' },
    ];
    const year = computeYearStats(2026, makeCtx({}, baseSettings, holidays), holidays);
    expect(year.holidayCounts).toEqual({ official: 1, religious: 1, half: 1, total: 3 });
    const cell = year.heatmap.find((c) => c.dateKey === '2026-03-19')!;
    expect(cell.isHoliday).toBe(true);
    expect(cell.isHalfDayHoliday).toBe(true);
  });

  it('ısı haritası hafta sütunlarına tamamlanır ve en uzun seriyi bulur', () => {
    const year = computeYearStats(
      2026,
      makeCtx({ '2026-03': [overtime('2026-03-09', 1), overtime('2026-03-10', 1), overtime('2026-03-11', 1), overtime('2026-03-13', 2)] }),
      [],
    );
    expect(year.heatmap.length % 7).toBe(0);
    expect(year.longestStreak).toBe(3);
    expect(year.overtimeDays).toBe(4);
  });

  it('artık yılda 366 günlük hücre üretir', () => {
    const year = computeYearStats(2028, makeCtx({}), []);
    expect(year.heatmap.filter((c) => c.dateKey).length).toBe(366);
  });
});

describe('buildLimitInfo / buildComparison', () => {
  it('limit doluluğunu ve kalan saati hesaplar', () => {
    const info = buildLimitInfo(135, 2026, new Date(2026, 5, 1));
    expect(info.limitHours).toBe(270);
    expect(info.percent).toBeCloseTo(50, 6);
    expect(info.remainingHours).toBe(135);
    expect(info.isOver).toBe(false);
    expect(info.projectedHours).not.toBeNull();
  });

  it('limit aşılınca isOver true, kalan 0', () => {
    const info = buildLimitInfo(280, 2025, new Date(2026, 5, 1));
    expect(info.isOver).toBe(true);
    expect(info.remainingHours).toBe(0);
    expect(info.projectedHours).toBeNull(); // geçmiş yıl için tahmin yok
  });

  it('yılın ilk haftalarında tahmin üretmez', () => {
    expect(buildLimitInfo(10, 2026, new Date(2026, 0, 20)).projectedHours).toBeNull();
  });

  it('önceki yıl verisi yoksa karşılaştırma null', () => {
    const current = computeYearStats(2026, makeCtx({ '2026-03': [overtime('2026-03-10', 2)] }), []);
    const prev = computeYearStats(2025, makeCtx({}), []);
    expect(buildComparison(current, prev)).toBeNull();
  });

  it('önceki yıla göre yüzde değişimi', () => {
    const data: MonthlyData = {
      '2025-03': [overtime('2025-03-11', 2)],
      '2026-03': [overtime('2026-03-10', 3)],
    };
    const ctx = makeCtx(data);
    const comparison = buildComparison(computeYearStats(2026, ctx, []), computeYearStats(2025, ctx, []))!;
    expect(comparison.hoursDeltaPct).toBeCloseTo(50, 6);
  });
});
