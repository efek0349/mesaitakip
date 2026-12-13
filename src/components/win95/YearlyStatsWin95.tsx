import React, { useEffect, useMemo, useState } from 'react';
import { Modal, TitleBar, Frame } from '@react95/core';
import { ChartColumn } from 'lucide-react';
import { useYearlyStatsLogic } from '../../hooks/useYearlyStatsLogic';
import { useModalCenterPosition } from '../../hooks/useModalCenterPosition';
import { formatHours } from '../../utils/dateUtils';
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
} from '../yearlyStatsParts';
import { formatCurrency, formatDayCount } from '../yearlyStatsHelpers';

interface YearlyStatsWin95Props {
  isOpen: boolean;
  onClose: () => void;
}

const cardStyle: React.CSSProperties = {
  background: '#ffffff',
  color: '#000000',
  padding: 8,
  marginBottom: 8,
};

const cardTitleStyle: React.CSSProperties = {
  fontSize: '0.75rem',
  fontWeight: 700,
  color: '#000',
  lineHeight: 1.2,
};

const cardSubStyle: React.CSSProperties = {
  fontSize: '0.625rem',
  fontWeight: 600,
  color: '#4b5563',
  marginTop: 1,
};

interface Card95Props {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}

const Card95: React.FC<Card95Props> = ({ title, subtitle, right, children }) => (
  <Frame boxShadow="in" bgColor="material" style={cardStyle}>
    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
      <div style={{ minWidth: 0 }}>
        <div style={cardTitleStyle}>{title}</div>
        {subtitle && <div style={cardSubStyle}>{subtitle}</div>}
      </div>
      {right && <div style={{ textAlign: 'right', flexShrink: 0 }}>{right}</div>}
    </div>
    <div style={{ marginTop: 8 }}>{children}</div>
  </Frame>
);

// Win95 kutucukları: düz, köşesiz, ince gri çerçeve
const tile95: React.CSSProperties = { borderRadius: 0, border: '1px solid #808080', background: '#f3f4f6' };

/**
 * YearlyStatsWin95 — yıllık istatistik ekranının Windows 95 görünümü.
 * Hesaplama `useYearlyStatsLogic`'te; ısı haritası/grafikler tema-bağımsız
 * `yearlyStatsParts` bileşenlerinden gelir (renkler üst öğeden miras alınır).
 */
export const YearlyStatsWin95: React.FC<YearlyStatsWin95Props> = ({ isOpen, onClose }) => {
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const [year, setYear] = useState(currentYear);
  const stats = useYearlyStatsLogic(year);
  const position = useModalCenterPosition(360);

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
    <Modal
      key={`yearly-stats-modal-${position.orientationKey}`}
      id="yearly-stats-modal"
      title="İstatistikler"
      titleBarOptions={[
        <Modal.Minimize key="minimize" />,
        <TitleBar.Close key="close" onClick={onClose} />,
      ]}
      buttons={[{ value: 'Kapat', onClick: onClose }]}
      dragOptions={{ defaultPosition: position }}
      style={{ width: 360 }}
    >
      <div style={{ padding: 4, maxHeight: position.maxHeight, overflowY: 'auto' }}>
        {/* Yıl seçici */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 8,
            padding: '2px 2px 0',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.75rem', fontWeight: 700 }}>
            <ChartColumn size={14} aria-hidden="true" /> Yıllık Özet
          </span>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.6875rem', fontWeight: 700 }}>
            Yıl:
            <select
              value={year}
              onChange={(event) => setYear(Number(event.target.value))}
              aria-label="Yıl seç"
              style={{
                fontSize: '0.6875rem',
                fontWeight: 700,
                padding: '1px 3px',
                background: '#ffffff',
                border: '1px solid #808080',
                color: '#000',
              }}
            >
              {yearOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        </div>

        {!stats.ready ? (
          <Frame boxShadow="in" bgColor="material" style={{ padding: 16, textAlign: 'center', fontSize: '0.6875rem' }}>
            Hesaplanıyor…
          </Frame>
        ) : (
          <>
            {!stats.hasEntries && (
              <Frame
                boxShadow="in"
                bgColor="material"
                style={{ padding: '4px 6px', marginBottom: 8, fontSize: '0.625rem', fontWeight: 700 }}
              >
                {year} yılı için kayıtlı girdi yok. Yalnızca resmi tatiller gösteriliyor.
              </Frame>
            )}
            {stats.holidaysLoading && (
              <div role="status" style={{ marginBottom: 6, fontSize: '0.625rem', fontWeight: 700, color: '#4b5563' }}>
                Tatil verisi güncelleniyor…
              </div>
            )}

            <Card95 title="Yasal Sınır" subtitle={`Yıllık ${stats.limit.limitHours} saat fazla mesai sınırı`}>
              <LimitBar limit={stats.limit} />
            </Card95>

            <Card95
              title="Yıllık Isı Haritası"
              subtitle="Günlük fazla mesai yoğunluğu"
              right={
                <>
                  <div style={{ fontSize: '0.75rem', fontWeight: 900, color: '#1d4ed8', lineHeight: 1 }}>
                    {formatHours(stats.totalOvertimeHours)}
                  </div>
                  <div style={{ fontSize: '0.625rem', fontWeight: 700, color: '#4b5563', marginTop: 1 }}>
                    {formatDayCount(stats.totalOvertimeDays)} gün
                  </div>
                </>
              }
            >
              <HeatmapGrid key={year} cells={stats.heatmap} />
              <div style={{ marginTop: 6 }}>
                <HeatLegend />
              </div>
              {comparison && (
                <div style={{ marginTop: 6, display: 'flex', justifyContent: 'flex-end' }}>
                  <DeltaChip label="Önceki yıl" pct={comparison.hoursDeltaPct} upIsGood={false} />
                </div>
              )}
            </Card95>

            <Card95 title="Aylara Göre Mesai" subtitle="Aylık toplam fazla mesai saati">
              <MonthlyBars months={stats.months} height={76} />
              <div style={{ marginTop: 8 }}>
                <StatTiles items={highlightItems} tileStyle={tile95} />
              </div>
            </Card95>

            <Card95
              title="Kazanç Dağılımı"
              subtitle={`${year} yılı brüt kazancın kalemleri`}
              right={
                <>
                  <div style={{ fontSize: '0.625rem', fontWeight: 700, color: '#4b5563', textTransform: 'uppercase' }}>Net</div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 900, color: '#047857', lineHeight: 1 }}>
                    {formatCurrency(stats.netEarnings)}
                  </div>
                </>
              }
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <DonutChart
                  segments={stats.earnings}
                  centerLabel="BRÜT"
                  centerValue={formatCurrency(stats.grossEarnings)}
                  size={112}
                  ring={15}
                />
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {stats.earnings.map((segment) => (
                    <div key={segment.key} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ width: 9, height: 9, borderRadius: 2, background: segment.color, flexShrink: 0 }} />
                      <span
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: '0.6875rem',
                          fontWeight: 700,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {segment.label}
                      </span>
                      <span style={{ fontSize: '0.625rem', fontWeight: 700, color: '#4b5563', flexShrink: 0 }}>
                        {Math.round(segment.percent)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                <Frame boxShadow="in" bgColor="material" style={{ flex: 1, padding: '2px 5px' }}>
                  <div style={{ fontSize: '0.625rem', fontWeight: 700, color: '#4b5563', textTransform: 'uppercase' }}>Brüt</div>
                  <div style={{ fontSize: '0.6875rem', fontWeight: 900 }}>{formatCurrency(stats.grossEarnings)}</div>
                </Frame>
                <Frame boxShadow="in" bgColor="material" style={{ flex: 1, padding: '2px 5px' }}>
                  <div style={{ fontSize: '0.625rem', fontWeight: 700, color: '#92400e', textTransform: 'uppercase' }}>Kesinti</div>
                  <div style={{ fontSize: '0.6875rem', fontWeight: 900 }}>−{formatCurrency(stats.totalDeductions)}</div>
                </Frame>
                <Frame boxShadow="in" bgColor="material" style={{ flex: 1, padding: '2px 5px' }}>
                  <div style={{ fontSize: '0.625rem', fontWeight: 700, color: '#047857', textTransform: 'uppercase' }}>Net</div>
                  <div style={{ fontSize: '0.6875rem', fontWeight: 900 }}>{formatCurrency(stats.netEarnings)}</div>
                </Frame>
              </div>

              {(comparison || stats.paidLeaveValue > 0) && (
                <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  {stats.paidLeaveValue > 0 ? (
                    <span style={{ fontSize: '0.625rem', fontWeight: 700, color: '#4b5563' }}>
                      Ücretli izin değeri (maaşa dahil): {formatCurrency(stats.paidLeaveValue)}
                    </span>
                  ) : (
                    <span />
                  )}
                  {comparison && <DeltaChip label="Önceki yıl" pct={comparison.netDeltaPct} upIsGood />}
                </div>
              )}
            </Card95>

            <Card95 title="Kesintiler" subtitle="TES, haciz, avans ve ücretsiz izin">
              <DeductionBar items={stats.deductionItems} />
            </Card95>

            <Card95 title="Mesai Türüne Göre" subtitle="Hafta içi, Pazar ve resmi tatil mesaisi">
              <RowBars rows={typeRows} />
            </Card95>

            <Card95 title="Gün Sayıları">
              <RowBars rows={dayRows} />
            </Card95>
          </>
        )}
      </div>
    </Modal>
  );
};
