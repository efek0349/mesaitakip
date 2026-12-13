import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChartColumn, X, CalendarRange } from 'lucide-react';
import { useYearlyStatsLogic } from '../hooks/useYearlyStatsLogic';
import { useAndroidSafeArea } from '../hooks/useAndroidSafeArea';
import { useDialogFocus } from '../hooks/useDialogFocus';
import {
  DeductionBar,
  DeltaChip,
  DonutChart,
  HeatLegend,
  HeatmapGrid,
  LimitBar,
  MonthlyBars,
  RowBars,
  StatTiles,
} from './yearlyStatsParts';
import { formatCurrency, formatDayCount } from './yearlyStatsHelpers';
import { formatHours } from '../utils/dateUtils';

interface YearlyStatsTailwindProps {
  isOpen: boolean;
  onClose: () => void;
}

const CARD =
  'rounded-2xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 p-4 shadow-sm text-gray-900 dark:text-gray-100';

interface CardProps {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}

const Card: React.FC<CardProps> = ({ title, subtitle, right, children }) => (
  <section className={CARD}>
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <h3 className="text-xs font-extrabold">{title}</h3>
        {subtitle && <p className="text-[0.6875rem] font-semibold text-gray-500 dark:text-gray-400">{subtitle}</p>}
      </div>
      {right && <div className="text-right flex-shrink-0">{right}</div>}
    </div>
    <div className="mt-3">{children}</div>
  </section>
);

/**
 * YearlyStatsTailwind — yıllık istatistik ekranının Klasik / Windows 11 görünümü.
 * Tüm hesaplama `useYearlyStatsLogic` → `utils/yearlyStatsCalc`te; bu bileşen yalnızca kartları çizer.
 */
export const YearlyStatsTailwind: React.FC<YearlyStatsTailwindProps> = ({ isOpen, onClose }) => {
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const [year, setYear] = useState(currentYear);
  const stats = useYearlyStatsLogic(year);
  const { modalStyle } = useAndroidSafeArea();
  const dialogRef = useDialogFocus<HTMLDivElement>(isOpen);
  const pressedOnBackdrop = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const yearOptions = useMemo(() => {
    const set = new Set<number>([currentYear]);
    stats.dataYears.forEach((value) => set.add(value));
    // Tatil verisi 2025'ten itibaren mevcut; yalnızca bir önceki yılı da
    // seçenek olarak ekle (2022-2024 gibi yıllar "0 tatil" göstermesin).
    if (currentYear > 2000) set.add(currentYear - 1);
    return Array.from(set).sort((a, b) => b - a);
  }, [currentYear, stats.dataYears]);

  if (!isOpen) return null;

  const { highlights, comparison } = stats;
  const highlightItems = [
    {
      key: 'busiest',
      label: 'En yoğun ay',
      value: highlights.busiestMonthLabel ? `${highlights.busiestMonthLabel} · ${formatHours(highlights.busiestMonthHours)}` : '—',
    },
    { key: 'avg-month', label: 'Aylık ortalama', value: highlights.averageMonthlyHours > 0 ? formatHours(highlights.averageMonthlyHours) : '—' },
    { key: 'avg-day', label: 'Mesai günü başına', value: highlights.averageHoursPerDay > 0 ? formatHours(highlights.averageHoursPerDay) : '—' },
    { key: 'streak', label: 'En uzun seri', value: highlights.longestStreak > 0 ? `${highlights.longestStreak} gün` : '—' },
  ];

  const typeRows = stats.typeBreakdown.map((slice) => ({
    key: slice.key,
    label: slice.label,
    value: slice.hours,
    valueLabel: formatHours(slice.hours),
    sublabel: slice.pay > 0 ? `Brüt ${formatCurrency(slice.pay)}` : undefined,
    color: slice.color,
  }));

  const dayRows = stats.dayCounts.map((item) => ({
    key: item.key,
    label: item.label,
    value: item.count,
    valueLabel: formatDayCount(item.count),
    color: item.color,
  }));

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 overflow-hidden animate-in fade-in duration-300"
      // Yanlışlıkla kapanmayı önle: kapanma için basma VE bırakma da arka planda olmalı
      // (içerikte başlayan bir kaydırma/seçim hareketi arka planda bitince modal kapanmasın).
      onPointerDown={(event) => {
        pressedOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pressedOnBackdrop.current && event.target === event.currentTarget) onClose();
        pressedOnBackdrop.current = false;
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="yearly-stats-title"
        tabIndex={-1}
        className="bg-gray-50 dark:bg-dark-bg rounded-[28px] w-full max-w-lg shadow-2xl flex flex-col max-h-[92vh] border border-white/10 overflow-hidden animate-in zoom-in-95 duration-300 outline-none"
        style={modalStyle}
      >
        {/* Başlık + yıl seçici */}
        <div className="flex-shrink-0 flex items-center justify-between gap-2 p-4 pb-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="relative p-2 bg-gradient-to-br from-sky-500 to-blue-600 text-white rounded-xl shadow-[0_4px_10px_-2px_rgba(37,99,235,0.5),inset_0_1px_2px_rgba(255,255,255,0.4)] border-b-2 border-blue-800 overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
              <ChartColumn className="w-4 h-4 relative z-10" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="yearly-stats-title" className="text-sm font-extrabold text-gray-900 dark:text-gray-100 leading-tight">
                İstatistikler
              </h2>
              <p className="text-[0.625rem] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-widest">
                Yıllık özet
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            <label className="relative flex items-center">
              <CalendarRange className="w-3.5 h-3.5 absolute left-2 pointer-events-none text-blue-700 dark:text-blue-300" aria-hidden="true" />
              <select
                value={year}
                onChange={(event) => setYear(Number(event.target.value))}
                aria-label="Yıl seç"
                className="appearance-none pl-7 pr-6 py-1.5 text-xs font-extrabold rounded-lg bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-200 border border-blue-200 dark:border-blue-800 outline-none cursor-pointer focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                {yearOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <span aria-hidden="true" className="pointer-events-none absolute right-2 text-[0.625rem] text-blue-700 dark:text-blue-300">
                ▾
              </span>
            </label>
            <button
              type="button"
              onClick={onClose}
              aria-label="Kapat"
              className="p-1.5 rounded-lg bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300 active:scale-95 transition-transform focus-visible:ring-2 focus-visible:ring-blue-500 outline-none"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* İçerik */}
        <div className="overflow-y-auto px-3 pb-4 pt-1 space-y-3">
          {!stats.ready ? (
            <div className="p-10 text-center text-xs font-bold text-gray-500 dark:text-gray-400" role="status">
              Hesaplanıyor…
            </div>
          ) : (
            <>
              {!stats.hasEntries && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 px-3 py-2 text-[0.6875rem] font-semibold text-amber-800 dark:text-amber-200">
                  {year} yılı için kayıtlı mesai/izin girdisi yok. Yalnızca resmi tatiller gösteriliyor.
                </div>
              )}
              {stats.holidaysLoading && (
                <div role="status" className="px-1 text-[0.625rem] font-semibold text-gray-500 dark:text-gray-400">
                  Tatil verisi güncelleniyor; tatil sayıları küçük bir değişiklik gösterebilir.
                </div>
              )}

              {/* Yasal sınır */}
              <Card title="Yasal Sınır" subtitle={`Yıllık ${stats.limit.limitHours} saat fazla mesai sınırı`}>
                <LimitBar limit={stats.limit} />
              </Card>

              {/* Yıllık Isı Haritası */}
              <Card
                title="Yıllık Isı Haritası"
                subtitle="Günlük fazla mesai yoğunluğu"
                right={
                  <>
                    <div className="text-sm font-black text-blue-600 dark:text-blue-300 leading-none">
                      {formatHours(stats.totalOvertimeHours)}
                    </div>
                    <div className="text-[0.625rem] font-bold text-gray-500 dark:text-gray-400 mt-0.5">
                      {formatDayCount(stats.totalOvertimeDays)} gün
                    </div>
                  </>
                }
              >
                <HeatmapGrid key={year} cells={stats.heatmap} />
                <div className="mt-2">
                  <HeatLegend />
                </div>
                {comparison && (
                  <div className="mt-2 flex justify-end" title={`${comparison.previousYear} yılı: ${formatHours(comparison.previousHours)}`}>
                    <DeltaChip label="Önceki yıl" pct={comparison.hoursDeltaPct} upIsGood={false} />
                  </div>
                )}
              </Card>

              {/* Aylık dağılım */}
              <Card title="Aylara Göre Mesai" subtitle="Aylık toplam fazla mesai saati">
                <MonthlyBars months={stats.months} />
                <div className="mt-3">
                  <StatTiles items={highlightItems} tileStyle={{ borderRadius: 12 }} />
                </div>
              </Card>

              {/* Kazanç Dağılımı */}
              <Card
                title="Kazanç Dağılımı"
                subtitle={`${year} yılı brüt kazancın kalemleri`}
                right={
                  <>
                    <div className="text-[0.625rem] font-bold text-gray-500 dark:text-gray-400 uppercase">Net</div>
                    <div className="text-sm font-black text-emerald-600 dark:text-emerald-400 leading-none">
                      {formatCurrency(stats.netEarnings)}
                    </div>
                  </>
                }
              >
                <div className="flex items-center gap-3">
                  <DonutChart
                    segments={stats.earnings}
                    centerLabel="BRÜT"
                    centerValue={formatCurrency(stats.grossEarnings)}
                    size={118}
                    ring={16}
                  />
                  <div className="flex-1 min-w-0 space-y-2">
                    {stats.earnings.map((segment) => (
                      <div key={segment.key} className="flex items-center gap-2">
                        <span
                          className="flex-shrink-0 rounded-[3px]"
                          style={{ width: 10, height: 10, background: segment.color }}
                        />
                        <span className="flex-1 min-w-0 truncate text-[0.6875rem] font-bold">
                          {segment.label}
                        </span>
                        <span className="text-[0.6875rem] font-bold text-gray-500 dark:text-gray-400 flex-shrink-0">
                          {Math.round(segment.percent)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-gray-50 dark:bg-gray-900/40 px-2.5 py-1.5">
                    <div className="text-[0.625rem] font-bold text-gray-500 dark:text-gray-400 uppercase">Brüt</div>
                    <div className="text-[0.6875rem] font-extrabold">{formatCurrency(stats.grossEarnings)}</div>
                  </div>
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 px-2.5 py-1.5">
                    <div className="text-[0.625rem] font-bold text-amber-600 dark:text-amber-400 uppercase">Kesinti</div>
                    <div className="text-[0.6875rem] font-extrabold text-amber-700 dark:text-amber-300">
                      −{formatCurrency(stats.totalDeductions)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-emerald-50 dark:bg-emerald-900/20 px-2.5 py-1.5">
                    <div className="text-[0.625rem] font-bold text-emerald-600 dark:text-emerald-400 uppercase">Net</div>
                    <div className="text-[0.6875rem] font-extrabold text-emerald-700 dark:text-emerald-300">
                      {formatCurrency(stats.netEarnings)}
                    </div>
                  </div>
                </div>

                {(comparison?.netDeltaPct != null || stats.paidLeaveValue > 0) && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    {stats.paidLeaveValue > 0 ? (
                      <span className="text-[0.625rem] font-semibold text-gray-500 dark:text-gray-400">
                        Ücretli izin değeri (maaşa dahil): {formatCurrency(stats.paidLeaveValue)}
                      </span>
                    ) : (
                      <span />
                    )}
                    {comparison && (
                      <span title={`${comparison.previousYear} yılı net: ${formatCurrency(comparison.previousNet)}`}>
                        <DeltaChip label="Önceki yıl" pct={comparison.netDeltaPct} upIsGood />
                      </span>
                    )}
                  </div>
                )}
              </Card>

              {/* Kesintiler */}
              <Card title="Kesintiler" subtitle="TES, haciz, avans ve ücretsiz izin">
                <DeductionBar items={stats.deductionItems} />
              </Card>

              {/* Mesai türü */}
              <Card title="Mesai Türüne Göre" subtitle="Hafta içi, Pazar ve resmi tatil mesaisi">
                <RowBars rows={typeRows} />
              </Card>

              {/* Gün Sayıları */}
              <Card title="Gün Sayıları">
                <RowBars rows={dayRows} />
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
