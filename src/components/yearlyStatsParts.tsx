import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatHours, formatTurkishDateWithDay, parseDate, TURKISH_MONTH_ABBR } from '../utils/dateUtils';
import {
  HEAT_COLORS,
  HOLIDAY_COLOR,
  LEAVE_COLOR,
  TRACK_COLOR,
  formatCurrency,
  formatHourNumber,
  formatPercentDelta,
  limitColor,
} from './yearlyStatsHelpers';
import type { DeductionItem, LimitInfo, MonthPoint, YearlyHeatCell } from '../utils/yearlyStatsCalc';

/**
 * yearlyStatsParts — tema-bağımsız, SADECE görsel yapı taşları. Hem Tailwind
 * (Klasik/Win11) hem Win95 istatistik ekranı bunları paylaşır.
 *
 * Renk kuralı: metin rengi ASLA sabit verilmez; üst öğeden miras alınır
 * (`currentColor`), soluk metin `opacity` ile yapılır. Böylece açık/koyu tema ve
 * Win95 için ayrı renk tablosu gerekmez. Sabit hex yalnızca veri renkleridir.
 *
 * Sabitler/biçimlendiriciler `yearlyStatsHelpers.ts`'te tutulur (fast-refresh).
 */

const MUTED: React.CSSProperties = { opacity: 0.65 };
const SMALL_TEXT = '0.625rem'; // 10px — okunabilirlik alt sınırı

// ─── Isı haritası ──────────────────────────────────────────────────────────

export interface HeatmapGridProps {
  cells: YearlyHeatCell[];
  /** Hücreler arası boşluk (px). */
  gap?: number;
}

// row: 0 = Pazartesi (hücreler Pazartesi'den başlar)
const DAY_LABELS: { row: number; text: string }[] = [
  { row: 0, text: 'Pzt' },
  { row: 2, text: 'Çar' },
  { row: 4, text: 'Cum' },
];
/** Sütun başına düşen genişlik bu değerin altındaysa ay etiketleri birer atlayarak gösterilir (üst üste binmesin). */
const MIN_COLUMN_PX_FOR_ALL_MONTHS = 7;
const MONTH_ROW_HEIGHT = 12;
const LABEL_COL_PX = 22;

const describeCell = (cell: YearlyHeatCell): string => {
  if (!cell.dateKey) return '';
  const parts = [formatTurkishDateWithDay(parseDate(cell.dateKey))];
  if (cell.hours > 0) parts.push(`${formatHours(cell.hours)} fazla mesai`);
  if (cell.isLeave) parts.push('İzin');
  if (cell.isHoliday) parts.push(`${cell.holidayName ?? 'Tatil'}${cell.isHalfDayHoliday ? ' (yarım gün)' : ''}`);
  if (parts.length === 1) parts.push('Kayıt yok');
  return parts.join(' · ');
};

const cellShadow = (cell: YearlyHeatCell): string | undefined => {
  if (cell.isHoliday && cell.isLeave) return `inset 0 0 0 1px ${HOLIDAY_COLOR}, inset 0 0 0 2.5px ${LEAVE_COLOR}`;
  if (cell.isHoliday) return `inset 0 0 0 1.5px ${HOLIDAY_COLOR}`;
  if (cell.isLeave) return `inset 0 0 0 1.5px ${LEAVE_COLOR}`;
  return undefined;
};

const cellBackground = (cell: YearlyHeatCell): string => {
  if (cell.level === 0) {
    // Boş hücre: tatil/izin ise hafif renkli zemin (çerçeveye ek, küçük ekranda da seçilir)
    if (cell.isHoliday) return 'rgba(245,158,11,0.28)';
    if (cell.isLeave) return 'rgba(99,102,241,0.28)';
  }
  return HEAT_COLORS[cell.level];
};

/**
 * 53 sütun × 7 gün ısı haritası (GitHub katkı grafiği düzeni): ay ve gün etiketli,
 * tatil/izin çerçeveli, dokunarak/klavyeyle ayrıntı gösterir.
 *
 * Hücre boyutu SABİT DEĞİL: kapsayıcı genişliğine göre ölçeklenir
 * (`repeat(N, minmax(0,1fr))` + `aspect-ratio: 1`), 53 sütun dar mobil ekranda da sığar.
 * Dokunma: hücreye dokun → alttaki satırda tarih/saat/tatil bilgisi (title tooltip mobilde
 * çalışmadığı için). Klavye: odaklanıp ok tuşları (←→ hafta, ↑↓ gün).
 */
export const HeatmapGrid: React.FC<HeatmapGridProps> = ({ cells, gap = 2 }) => {
  const columns = Math.max(1, Math.ceil(cells.length / 7));
  const [selected, setSelected] = useState<number | null>(null);
  const gridWrapRef = useRef<HTMLDivElement>(null);
  const [columnPx, setColumnPx] = useState(8);

  // Dar ekranda ay etiketleri sığmaz: sütun genişliğini izleyip etiketleri seyrelt.
  useEffect(() => {
    const node = gridWrapRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const measure = () => setColumnPx((node.clientWidth - LABEL_COL_PX) / columns);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [columns]);
  const showAllMonths = columnPx >= MIN_COLUMN_PX_FOR_ALL_MONTHS;

  // Her ayın ilk gününün sütunu → ay etiketi konumu
  const monthMarks = useMemo(() => {
    const marks: { month: number; column: number }[] = [];
    const seen = new Set<number>();
    cells.forEach((cell, index) => {
      if (!cell.dateKey) return;
      const month = Number(cell.dateKey.slice(5, 7)) - 1;
      if (!seen.has(month)) {
        seen.add(month);
        marks.push({ month, column: Math.floor(index / 7) });
      }
    });
    return marks;
  }, [cells]);

  const handleClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-cell]');
      if (!target) return;
      const index = Number(target.dataset.cell);
      if (!cells[index]?.dateKey) return;
      setSelected((current) => (current === index ? null : index));
    },
    [cells],
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      const step =
        event.key === 'ArrowRight' ? 7 : event.key === 'ArrowLeft' ? -7 : event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      if (step === 0) return;
      event.preventDefault();
      setSelected((current) => {
        if (current === null) {
          const firstActive = cells.findIndex((cell) => cell.dateKey && cell.hours > 0);
          return firstActive >= 0 ? firstActive : cells.findIndex((cell) => cell.dateKey);
        }
        let next = current + step;
        while (next >= 0 && next < cells.length && !cells[next].dateKey) next += step;
        return next >= 0 && next < cells.length ? next : current;
      });
    },
    [cells],
  );

  const detail = selected !== null && cells[selected] ? describeCell(cells[selected]) : '';

  return (
    <div>
      <div
        role="group"
        aria-label="Yıllık fazla mesai ısı haritası. Ok tuşlarıyla gün seçebilirsiniz."
        tabIndex={0}
        onKeyDown={handleKeyDown}
        style={{ outlineOffset: 2 }}
      >
        {/*
          Tek CSS grid: 1. sütun gün etiketleri, 1. satır ay etiketleri, geri kalanı hücreler.
          Etiketler hücrelerle AYNI grid'de olduğundan satır/sütun hizası yapısal olarak garantidir.
        */}
        <div
          ref={gridWrapRef}
          onClick={handleClick}
          style={{
            display: 'grid',
            gridTemplateColumns: `${LABEL_COL_PX}px repeat(${columns}, minmax(0, 1fr))`,
            gridTemplateRows: `${MONTH_ROW_HEIGHT}px repeat(7, auto)`,
            gap,
            width: '100%',
          }}
        >
          {monthMarks
            .filter((mark) => showAllMonths || mark.month % 2 === 0)
            .map((mark) => (
              <span
                key={`m${mark.month}`}
                aria-hidden="true"
                style={{
                  gridColumn: mark.column + 2,
                  gridRow: 1,
                  fontSize: SMALL_TEXT,
                  fontWeight: 700,
                  lineHeight: `${MONTH_ROW_HEIGHT}px`,
                  whiteSpace: 'nowrap',
                  overflow: 'visible',
                  ...MUTED,
                }}
              >
                {TURKISH_MONTH_ABBR[mark.month]}
              </span>
            ))}

          {DAY_LABELS.map((label) => (
            <span
              key={`d${label.text}`}
              aria-hidden="true"
              style={{
                gridColumn: 1,
                gridRow: label.row + 2,
                display: 'flex',
                alignItems: 'center',
                fontSize: SMALL_TEXT,
                fontWeight: 700,
                lineHeight: 1,
                ...MUTED,
              }}
            >
              {label.text}
            </span>
          ))}

          {cells.map((cell, index) => {
            const isBlank = !cell.dateKey;
            const isSelected = selected === index;
            return (
              <span
                key={index}
                data-cell={isBlank ? undefined : index}
                title={isBlank ? undefined : describeCell(cell)}
                style={{
                  gridColumn: Math.floor(index / 7) + 2,
                  gridRow: (index % 7) + 2,
                  width: '100%',
                  aspectRatio: '1 / 1',
                  borderRadius: 1.5,
                  background: isBlank ? 'transparent' : cellBackground(cell),
                  boxShadow: isBlank ? undefined : cellShadow(cell),
                  cursor: isBlank ? 'default' : 'pointer',
                  outline: isSelected ? '2px solid currentColor' : undefined,
                  position: isSelected ? 'relative' : undefined,
                  zIndex: isSelected ? 1 : undefined,
                }}
              />
            );
          })}
        </div>
      </div>

      <div
        aria-live="polite"
        style={{ marginTop: 6, minHeight: 16, fontSize: '0.6875rem', fontWeight: 700, ...(detail ? null : MUTED) }}
      >
        {detail || 'Ayrıntı için bir güne dokunun'}
      </div>
    </div>
  );
};

/** Isı haritası göstergesi: yoğunluk skalası + tatil/izin çerçeve anahtarı. */
export const HeatLegend: React.FC = () => {
  const swatch = (background: string, shadow?: string): React.CSSProperties => ({
    display: 'inline-block', width: 11, height: 11, borderRadius: 3, background, boxShadow: shadow,
  });
  return (
    <div
      style={{
        display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
        gap: 6, fontSize: SMALL_TEXT, fontWeight: 700,
      }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, ...MUTED }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
          <i style={swatch('rgba(245,158,11,0.28)', `inset 0 0 0 1.5px ${HOLIDAY_COLOR}`)} /> Tatil
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
          <i style={swatch('rgba(99,102,241,0.28)', `inset 0 0 0 1.5px ${LEAVE_COLOR}`)} /> İzin
        </span>
      </span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
        <span style={MUTED}>Az</span>
        {HEAT_COLORS.map((color) => (
          <i key={color} style={swatch(color)} />
        ))}
        <span style={MUTED}>Çok</span>
      </span>
    </div>
  );
};

// ─── Donut ─────────────────────────────────────────────────────────────────

export interface DonutSegment {
  label: string;
  amount: number;
  color: string;
}

export interface DonutChartProps {
  segments: DonutSegment[];
  size?: number;
  ring?: number;
  centerLabel: string;
  centerValue: string;
}

/**
 * Bağımlılıksız SVG donut grafiği. Segment yayları `strokeDasharray` ile
 * çizilir; 0 veya negatif tutarlı segmentler atlanır. Merkez metin rengi
 * üst öğeden miras alınır (açık/koyu tema uyumlu).
 */
export const DonutChart: React.FC<DonutChartProps> = ({ segments, size = 130, ring = 16, centerLabel, centerValue }) => {
  const radius = (size - ring) / 2;
  const circumference = 2 * Math.PI * radius;
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.amount), 0);
  const ariaLabel = `${centerLabel} ${centerValue}. ${segments
    .filter((segment) => segment.amount > 0)
    .map((segment) => `${segment.label} ${formatCurrency(segment.amount)}`)
    .join(', ')}`;

  let consumed = 0;

  return (
    <div role="img" aria-label={ariaLabel} style={{ position: 'relative', width: size, height: size, flex: '0 0 auto' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: 'rotate(-90deg)' }} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={TRACK_COLOR} strokeWidth={ring} />
        {total > 0 &&
          segments.map((segment, index) => {
            const length = (Math.max(0, segment.amount) / total) * circumference;
            if (length <= 0) return null;
            const dash = `${length} ${circumference - length}`;
            const offset = -consumed;
            consumed += length;
            return (
              <circle
                key={index}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={segment.color}
                strokeWidth={ring}
                strokeDasharray={dash}
                strokeDashoffset={offset}
              />
            );
          })}
      </svg>
      <div
        aria-hidden="true"
        style={{
          position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', textAlign: 'center', pointerEvents: 'none',
        }}
      >
        <span style={{ fontSize: SMALL_TEXT, fontWeight: 800, letterSpacing: '0.4px', ...MUTED }}>{centerLabel}</span>
        <span style={{ fontSize: size >= 120 ? '0.9375rem' : '0.8125rem', fontWeight: 900, lineHeight: 1.15 }}>
          {centerValue}
        </span>
      </div>
    </div>
  );
};

// ─── Yasal limit çubuğu ────────────────────────────────────────────────────

export interface LimitBarProps {
  limit: LimitInfo;
}

/** 270 saatlik yıllık fazla mesai sınırı: doluluk çubuğu, kalan saat ve (varsa) yıl sonu tahmini. */
export const LimitBar: React.FC<LimitBarProps> = ({ limit }) => {
  const fill = Math.min(100, Math.max(0, limit.percent));
  const color = limitColor(limit.percent);
  const projectedPct =
    limit.projectedHours !== null ? Math.min(100, (limit.projectedHours / limit.limitHours) * 100) : null;
  const overBy = Math.max(0, limit.usedHours - limit.limitHours);
  const status = limit.isOver
    ? `Sınır ${formatHours(overBy)} aşıldı`
    : `Kalan: ${formatHours(limit.remainingHours)}`;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontSize: '0.8125rem', fontWeight: 900, color }}>
          {formatHourNumber(limit.usedHours)} / {limit.limitHours} s
        </span>
        <span style={{ fontSize: '0.6875rem', fontWeight: 800, color }}>{status}</span>
      </div>
      <div
        role="progressbar"
        aria-label="Yıllık fazla mesai sınırı"
        aria-valuemin={0}
        aria-valuemax={limit.limitHours}
        aria-valuenow={Math.round(limit.usedHours)}
        aria-valuetext={`${formatHours(limit.usedHours)} kullanıldı, ${status}`}
        style={{ position: 'relative', marginTop: 6, height: 10, borderRadius: 999, background: TRACK_COLOR, overflow: 'hidden' }}
      >
        <div
          style={{
            width: `${fill}%`, height: '100%', borderRadius: 999, background: color, transition: 'width 0.5s ease',
          }}
        />
        {projectedPct !== null && (
          <span
            aria-hidden="true"
            style={{
              position: 'absolute', top: 0, bottom: 0, left: `calc(${projectedPct}% - 1px)`, width: 2,
              background: 'currentColor', opacity: 0.55,
            }}
          />
        )}
      </div>
      <div style={{ marginTop: 4, display: 'flex', justifyContent: 'space-between', fontSize: SMALL_TEXT, fontWeight: 700, ...MUTED }}>
        <span>%{Math.round(limit.percent)} dolu</span>
        {limit.projectedHours !== null && <span>Yıl sonu tahmini: ~{formatHourNumber(limit.projectedHours)} s</span>}
      </div>
    </div>
  );
};

// ─── Aylık çubuk grafik ────────────────────────────────────────────────────

export interface MonthlyBarsProps {
  months: MonthPoint[];
  height?: number;
}

/** 12 aylık fazla mesai saati çubukları. Takip edilmeyen aylar soluk etiketle gösterilir. */
export const MonthlyBars: React.FC<MonthlyBarsProps> = ({ months, height = 84 }) => {
  const max = Math.max(1, ...months.map((point) => point.hours));
  const summary = months.map((point) => `${point.label} ${formatHours(point.hours)}`).join(', ');

  return (
    <div role="img" aria-label={`Aylık fazla mesai saatleri: ${summary}`}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height }}>
        {months.map((point) => (
          <div
            key={point.month}
            title={`${point.label}: ${formatHours(point.hours)}${point.tracked ? '' : ' (kayıt yok)'}`}
            style={{
              flex: 1, minWidth: 0, height: '100%', display: 'flex', flexDirection: 'column',
              justifyContent: 'flex-end', alignItems: 'center',
            }}
          >
            {point.hours > 0 && (
              <span style={{ fontSize: SMALL_TEXT, fontWeight: 800, lineHeight: 1.2, marginBottom: 2 }}>
                {Math.round(point.hours)}
              </span>
            )}
            <div
              style={{
                width: '100%',
                height: point.hours > 0 ? `${Math.max(4, (point.hours / max) * (height - 16))}px` : 3,
                borderRadius: 3,
                background: point.hours > 0 ? 'linear-gradient(180deg,#60a5fa,#2563eb)' : TRACK_COLOR,
              }}
            />
          </div>
        ))}
      </div>
      <div aria-hidden="true" style={{ display: 'flex', gap: 4, marginTop: 3 }}>
        {months.map((point) => (
          <span
            key={point.month}
            style={{
              flex: 1, minWidth: 0, textAlign: 'center', fontSize: SMALL_TEXT, fontWeight: 700,
              opacity: point.tracked ? 0.75 : 0.35,
            }}
          >
            {point.label}
          </span>
        ))}
      </div>
    </div>
  );
};

// ─── Kesinti çubuğu ────────────────────────────────────────────────────────

export interface DeductionBarProps {
  items: DeductionItem[];
}

/** Kesintilerin tek satırlık yığılmış çubuğu + kalem listesi (TES / haciz / avans / ücretsiz izin). */
export const DeductionBar: React.FC<DeductionBarProps> = ({ items }) => {
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  if (total <= 0) {
    return <div style={{ fontSize: '0.6875rem', fontWeight: 700, ...MUTED }}>Bu yıl kesinti yok.</div>;
  }
  return (
    <div>
      <div
        role="img"
        aria-label={`Kesintiler: ${items.map((item) => `${item.label} ${formatCurrency(item.amount)}`).join(', ')}`}
        style={{ display: 'flex', height: 10, borderRadius: 999, overflow: 'hidden', background: TRACK_COLOR, gap: 1 }}
      >
        {items.map((item) => (
          <div key={item.key} style={{ width: `${(item.amount / total) * 100}%`, background: item.color }} />
        ))}
      </div>
      <div style={{ marginTop: 8, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 12px' }}>
        {items.map((item) => (
          <div key={item.key} style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
            <span style={{ width: 9, height: 9, borderRadius: 2, background: item.color, flex: '0 0 auto' }} />
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '0.6875rem', fontWeight: 700 }}>
              {item.label}
            </span>
            <span style={{ fontSize: '0.6875rem', fontWeight: 800, flex: '0 0 auto' }}>{formatCurrency(item.amount)}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

// ─── Yatay oran çubukları (gün sayıları, mesai türü dağılımı) ───────────────

export interface RowBarItem {
  key: string;
  label: string;
  /** Çubuk uzunluğu için ham değer. */
  value: number;
  /** Sağda gösterilen metin. */
  valueLabel: string;
  /** Çubuğun altında soluk ikincil metin (opsiyonel). */
  sublabel?: string;
  color: string;
}

export interface RowBarsProps {
  rows: RowBarItem[];
}

export const RowBars: React.FC<RowBarsProps> = ({ rows }) => {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {rows.map((row) => (
        <div key={row.key}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: '0.6875rem', fontWeight: 700 }}>
            <span>{row.label}</span>
            <span>{row.valueLabel}</span>
          </div>
          <div style={{ marginTop: 3, height: 9, borderRadius: 999, background: TRACK_COLOR, overflow: 'hidden' }}>
            <div
              style={{
                height: '100%', borderRadius: 999, background: row.color,
                width: row.value > 0 ? `${Math.max(3, (row.value / max) * 100)}%` : 0,
                transition: 'width 0.4s ease',
              }}
            />
          </div>
          {row.sublabel && <div style={{ marginTop: 2, fontSize: SMALL_TEXT, fontWeight: 700, ...MUTED }}>{row.sublabel}</div>}
        </div>
      ))}
    </div>
  );
};

// ─── Özet kutucukları + karşılaştırma ──────────────────────────────────────

export interface StatTileItem {
  key: string;
  label: string;
  value: string;
}

export interface StatTilesProps {
  items: StatTileItem[];
  /** Kutucuk görünümü (arka plan/çerçeve) üst bileşenden gelir: tema farkı orada. */
  tileStyle?: React.CSSProperties;
}

export const StatTiles: React.FC<StatTilesProps> = ({ items, tileStyle }) => (
  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
    {items.map((item) => (
      <div key={item.key} style={{ padding: '6px 8px', background: 'rgba(148,163,184,0.14)', ...tileStyle }}>
        <div style={{ fontSize: SMALL_TEXT, fontWeight: 700, textTransform: 'uppercase', ...MUTED }}>{item.label}</div>
        <div style={{ fontSize: '0.75rem', fontWeight: 900 }}>{item.value}</div>
      </div>
    ))}
  </div>
);

export interface DeltaChipProps {
  label: string;
  /** Yüzde değişim; null ise (önceki değer 0) çipi göstermeyiz. */
  pct: number | null;
  /** Artış iyi mi? Kazançta evet (yeşil), fazla mesai saatinde nötr/kehribar. */
  upIsGood: boolean;
}

export const DeltaChip: React.FC<DeltaChipProps> = ({ label, pct, upIsGood }) => {
  if (pct === null) return null;
  const rounded = Math.round(pct);
  const up = rounded > 0;
  const color = rounded === 0 ? '#64748b' : up === upIsGood ? '#059669' : '#d97706';
  return (
    <span
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 7px', borderRadius: 999,
        border: `1px solid ${color}`, color, fontSize: SMALL_TEXT, fontWeight: 800, whiteSpace: 'nowrap',
      }}
    >
      <span aria-hidden="true">{rounded === 0 ? '＝' : up ? '▲' : '▼'}</span>
      {label} {formatPercentDelta(pct)}
    </span>
  );
};
