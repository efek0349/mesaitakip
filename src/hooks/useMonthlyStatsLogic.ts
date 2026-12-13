import React, { useMemo } from 'react';
import { useOvertimeData } from './useOvertimeData';
import { useSalarySettings } from './useSalarySettings';
import { useHolidays } from './useHolidays';
import { calculateEffectiveHours, parseDate, calculateMonthlyAllowances, calculateWeeklyHoursForSunday, isSaturdayWorkday, getMonthKey } from '../utils/dateUtils';
import { getAttachmentForMonth } from '../utils/attachmentUtils';
import { getAdvanceDuesForMonth, sumAdvanceDues, getAdvanceDueLines } from '../utils/advanceUtils';
import { calculateSeverancePay, calculateNoticePay } from '../utils/salaryUtils';
import { getIncomeTaxBrackets } from '../utils/incomeTaxUtils';
import { getOvertimeDeductions } from '../utils/overtimeTaxUtils';
import { calculateAnnualLeave } from '../utils/annualLeaveUtils';
import { getUpcomingHolidays } from '../utils/holidayUtils';
import { calcTotalHours } from '../types/overtime';
import { YEARLY_LIMIT_HOURS } from '../constants';

/**
 * useMonthlyStatsLogic — MonthlyStats.tsx'in TÜM hesaplama mantığı.
 * Tailwind ve Win95 versiyonları arasında PAYLAŞILAN tek doğruluk kaynağı.
 * Görsel katman (MonthlyStatsTailwind.tsx / MonthlyStatsWin95.tsx) bu
 * hook'un döndürdüğü hesaplanmış değerleri kullanır, kendi hesaplama
 * mantığını tutmaz.
 */
export function useMonthlyStatsLogic(currentDate: Date) {
  const [showLimitInfo, setShowLimitInfo] = React.useState(false);
  const [showSeveranceDetailsRaw, setShowSeveranceDetails] = React.useState(false);
  const [showOvertimeDetails, setShowOvertimeDetails] = React.useState(false);
  const [showLeaveHolidayDetails, setShowLeaveHolidayDetails] = React.useState(false);

  const { getMonthlyTotal, getYearlyTotal, getMonthlyEntries, clearMonthData, monthlyData, isLoaded: dataLoaded } = useOvertimeData();
  const { getOvertimeRate, getHourlyRate, getSalaryForDate, settings, isLoaded: salaryLoaded } = useSalarySettings();
  const { getHoliday } = useHolidays(currentDate.getFullYear(), true);

  // "Yaklaşan Tatiller" özeti, ekranda gezinilen ay/yıl (currentDate) ne
  // olursa olsun HER ZAMAN gerçek "bugün"e göre hesaplanmalı — bu yüzden
  // yukarıdaki useHolidays çağrısından (currentDate.getFullYear()'a bağlı)
  // bağımsız, gerçek yılın bitişik yıllarını (loadAdjacentYears) da
  // kapsayan ayrı bir örnek kullanılıyor. Dini/resmi tatil verileri global
  // paylaşılan state'te tutulduğundan (useResmiHolidays/useDiniHolidays)
  // bu ikinci çağrı ek bir ağ isteğine yol açmıyor.
  const today = React.useMemo(() => new Date(), []);
  const { allHolidays: allHolidaysNearToday } = useHolidays(today.getFullYear(), true);

  // Kıdem tazminatı ayarı kapatıldığında detay da kapalı sayılır (türetilmiş değer)
  const showSeveranceDetails = !!settings.showSeverancePay && showSeveranceDetailsRaw;

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const monthSalary = getSalaryForDate(currentDate);
  const isSaturdayWork = isSaturdayWorkday(settings);

  const monthlyTotal = useMemo(() => getMonthlyTotal(year, month, settings.deductBreakTime), [year, month, settings.deductBreakTime, getMonthlyTotal, monthlyData]);
  const yearlyTotal = useMemo(() => getYearlyTotal(year, settings.deductBreakTime, settings.dailyWorkingHours), [year, settings.deductBreakTime, getYearlyTotal, monthlyData, settings.dailyWorkingHours]);
  const monthlyEntries = useMemo(() => getMonthlyEntries(year, month), [year, month, getMonthlyEntries, monthlyData]);

  const isOverLimit = yearlyTotal > YEARLY_LIMIT_HOURS;
  const isLoading = !dataLoaded || !salaryLoaded;

  const overtimeStats = useMemo(() => {
    const stats = {
      normal: { hours: 0, payment: 0 },
      sunday: { hours: 0, payment: 0 },
      holiday: { hours: 0, payment: 0 },
      leave: { hours: 0, deduction: 0 },
      mahsup: { hours: 0, payment: 0 },
      total: { hours: 0, payment: 0 }
    };

    let remainingMahsupHours = monthlyEntries
      .filter(entry => entry.type === 'leave' && (entry.isPaid === false) && entry.deductFromOvertime)
      .reduce((sum, entry) => sum + (entry.isFullDay ? settings.dailyWorkingHours : calcTotalHours(entry)), 0);

    monthlyEntries.forEach(entry => {
      if (entry.type === 'leave') {
        const entryIsPaid = entry.isPaid !== undefined ? entry.isPaid : true;
        if (!entryIsPaid && !entry.deductFromOvertime) {
          const hours = entry.isFullDay ? settings.dailyWorkingHours : calcTotalHours(entry);
          const hourlyRate = getHourlyRate(parseDate(entry.date));
          stats.leave.hours += hours;
          stats.leave.deduction += hours * hourlyRate;
        }
      }
    });

    const overtimeEntries = monthlyEntries
      .filter(entry => entry.type === 'overtime')
      .map(entry => {
        const entryDate = parseDate(entry.date);
        const holiday = getHoliday(entryDate);
        const isHolidayDate = holiday !== undefined;
        const isSunday = entryDate.getDay() === 0;

        const totalHours = calcTotalHours(entry);
        const effectiveHours = calculateEffectiveHours(totalHours, settings.deductBreakTime);

        let weeklyHours = undefined;
        if (isSunday && !isHolidayDate) {
          weeklyHours = calculateWeeklyHoursForSunday(entryDate, monthlyData, isSaturdayWork, settings.dailyWorkingHours);
        }

        const overtimeRate = getOvertimeRate(entryDate, isHolidayDate, weeklyHours);

        return {
          effectiveHours,
          overtimeRate,
          isHoliday: isHolidayDate,
          isSunday: isSunday && !isHolidayDate,
          isNormal: !isHolidayDate && !isSunday
        };
      });

    overtimeEntries.forEach(e => {
      const payment = e.effectiveHours * (e.overtimeRate || 0);
      stats.total.hours += e.effectiveHours;
      stats.total.payment += payment;

      if (e.isNormal) {
        stats.normal.hours += e.effectiveHours;
        stats.normal.payment += payment;
      } else if (e.isSunday) {
        stats.sunday.hours += e.effectiveHours;
        stats.sunday.payment += payment;
      } else if (e.isHoliday) {
        stats.holiday.hours += e.effectiveHours;
        stats.holiday.payment += payment;
      }
    });

    const normalEntries = overtimeEntries.filter(e => e.isNormal);
    normalEntries.forEach(e => {
      const deduct = Math.min(e.effectiveHours, remainingMahsupHours);
      if (deduct > 0) {
        stats.mahsup.hours += deduct;
        stats.mahsup.payment += deduct * (e.overtimeRate || 0);
        remainingMahsupHours -= deduct;
      }
    });

    if (remainingMahsupHours > 0) {
      const sundayEntries = overtimeEntries.filter(e => e.isSunday);
      sundayEntries.forEach(e => {
        const deduct = Math.min(e.effectiveHours, remainingMahsupHours);
        if (deduct > 0) {
          stats.mahsup.hours += deduct;
          stats.mahsup.payment += deduct * (e.overtimeRate || 0);
          remainingMahsupHours -= deduct;
        }
      });
    }

    if (remainingMahsupHours > 0) {
      const holidayEntries = overtimeEntries.filter(e => e.isHoliday);
      holidayEntries.forEach(e => {
        const deduct = Math.min(e.effectiveHours, remainingMahsupHours);
        if (deduct > 0) {
          stats.mahsup.hours += deduct;
          stats.mahsup.payment += deduct * (e.overtimeRate || 0);
          remainingMahsupHours -= deduct;
        }
      });
    }

    if (remainingMahsupHours > 0) {
      const hourlyRate = getHourlyRate(new Date(year, month));
      stats.mahsup.hours += remainingMahsupHours;
      stats.mahsup.payment += remainingMahsupHours * hourlyRate;
    }

    return stats;
  }, [monthlyEntries, getHoliday, getOvertimeRate, getHourlyRate, settings.deductBreakTime, isSaturdayWork, monthlyData, settings.dailyWorkingHours, year, month]);

  const allowanceData = useMemo(() => {
    return calculateMonthlyAllowances(year, month, monthlyData, settings, getHoliday, isSaturdayWork);
  }, [year, month, monthlyData, settings, getHoliday, isSaturdayWork]);

  const severanceData = useMemo(() => {
    return calculateSeverancePay(settings, monthSalary);
  }, [settings, monthSalary]);

  const noticePayData = useMemo(() => {
    return calculateNoticePay(settings, Number(settings.noticePayCumulativeBase) || 0, getIncomeTaxBrackets(settings));
  }, [settings]);

  // Yıllık izin özeti (HAK EDİLEN / KALAN) — Ayarlar > Kıdem sekmesindeki
  // önizlemeyle aynı hesaplama fonksiyonu, gerçek kayıtlı `settings` ile.
  const annualLeaveInfo = useMemo(() => calculateAnnualLeave(settings), [settings]);

  // Yaklaşan ilk 5 resmi/dini tatil, bugünden itibaren kalan gün sayısıyla.
  // isWorkday: bu tatil, kullanıcının NORMALDE çalıştığı bir güne mi denk
  // geliyor? Pazar hiçbir zaman standart iş günü değildir; Cumartesi ise
  // yalnızca `isSaturdayWork` (Ayarlar > Genel'deki otomatik/manuel Cumartesi
  // çalışma tercihi) true ise iş günü sayılır — calculateMonthlyAllowances
  // içindeki `isStandardWorkDay` ile AYNI kural, tek doğruluk kaynağı korunuyor.
  const upcomingHolidays = useMemo(() => {
    const rawUpcoming = getUpcomingHolidays(allHolidaysNearToday, today, 2);
    return rawUpcoming.map(h => ({
      ...h,
      isWorkday: isSaturdayWork ? h.dayOfWeek !== 0 : (h.dayOfWeek !== 0 && h.dayOfWeek !== 6),
    }));
  }, [allHolidaysNearToday, today, isSaturdayWork]);

  // isLoading true iken aşağıdaki türetilmiş finansal değerler hesaplanamaz
  // (orijinal kod erken return ile bunu engelliyordu). ready=false ise
  // çağıran component'in loading/skeleton göstermesi gerekiyor.
  const ready = !isLoading;

  const monthlyGrossSalary = Number(monthSalary.monthlyGrossSalary) || 0;
  const bonus = Number(monthSalary.bonus) || 0;
  const salaryBase = monthlyGrossSalary - overtimeStats.leave.deduction;
  const salarySum = salaryBase + bonus;

  const currentTesRate = settings.hasTES ? (Number(settings.tesRate) || 3) : 0;
  const tesDeduction = settings.hasTES ? salarySum * (currentTesRate / 100) : 0;

  const overtimeBeforeTax = Math.max(0, overtimeStats.total.payment - overtimeStats.mahsup.payment);
  const overtimeTax = getOvertimeDeductions(overtimeBeforeTax, monthlyGrossSalary, month, settings);
  const netOvertimePayment = overtimeTax ? overtimeTax.net : overtimeBeforeTax;
  const netOvertimeHours = Math.max(0, monthlyTotal - overtimeStats.mahsup.hours);

  const effectiveAllowance = settings.showMealInExport ? allowanceData.total : 0;
  const totalEarningsBeforeAttachment = (salarySum - tesDeduction) + netOvertimePayment + effectiveAllowance;

  // Haciz ay bazlıdır: geçmiş aylar, haciz kaldırılmadan/değiştirilmeden önceki değerle hesaplanır.
  const monthAttachment = getAttachmentForMonth(settings, getMonthKey(currentDate));
  const attachmentRate = monthAttachment.rate;
  const attachmentDeduction = monthAttachment.enabled ? totalEarningsBeforeAttachment * (attachmentRate / 100) : 0;
  const finalEarningsBeforeAdvance = totalEarningsBeforeAttachment - attachmentDeduction;

  // AVANS: bu ay maaştan düşecek avans kesintileri (bu ayın tek seferlik avansları + önceki
  // aylarda alınmış taksitli avansların bu aya düşen taksitleri), ele geçecek tutardan
  // (haciz hesaplandıktan SONRA) düşülür. Haciz tabanı değişmez: avans maaşın önceden alınmış
  // bir kısmıdır, kesinti matrahını küçültmez.
  const advanceDues = getAdvanceDuesForMonth(settings.advanceHistory, getMonthKey(currentDate));
  const advanceTotal = sumAdvanceDues(advanceDues);
  const advanceCount = advanceDues.length;
  // Net Kazanç kartında ayrıntı satırları: tarih · tutar [2/2]. Önce taksitli, sonra taksitsiz avanslar.
  const advanceDueLines = getAdvanceDueLines(advanceDues);
  const finalEarnings = finalEarningsBeforeAdvance - advanceTotal;

  return {
    ready,
    isLoading,
    year, month,
    monthlyTotal, yearlyTotal, isOverLimit,
    overtimeStats, allowanceData, severanceData, noticePayData,
    annualLeaveInfo, upcomingHolidays,
    monthlyGrossSalary, bonus, salaryBase, salarySum,
    currentTesRate, tesDeduction,
    netOvertimePayment, netOvertimeHours, overtimeTax,
    effectiveAllowance, totalEarningsBeforeAttachment,
    attachmentRate, attachmentDeduction, finalEarnings, finalEarningsBeforeAdvance,
    advanceTotal, advanceCount, advanceDueLines,
    settings,
    showLimitInfo, setShowLimitInfo,
    showSeveranceDetails, setShowSeveranceDetails,
    showOvertimeDetails, setShowOvertimeDetails,
    showLeaveHolidayDetails, setShowLeaveHolidayDetails,
    clearMonthData,
  };
}
