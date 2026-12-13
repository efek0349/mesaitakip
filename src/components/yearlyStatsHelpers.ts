/**
 * yearlyStatsHelpers — yıllık istatistik ekranının tema-bağımsız sabitleri
 * ve biçimlendirme yardımcıları. Bileşen dosyasından (yearlyStatsParts)
 * AYRI tutulur ki React Fast Refresh kuralı (yalnızca bileşen export eden
 * dosyalar) ihlal edilmesin.
 */

// Az → Çok: 0 = veri yok, 1..4 = artan mesai yoğunluğu.
// Seviye 0 yarı saydamdır: açık ve koyu temada, zemin ne olursa olsun okunur kalır.
export const HEAT_COLORS = ['rgba(148,163,184,0.22)', '#bfdbfe', '#60a5fa', '#2563eb', '#1e40af'];

/** Tatil ve izin işaret renkleri (ısı haritası hücre çerçevesi + gösterge). */
export const HOLIDAY_COLOR = '#f59e0b';
export const LEAVE_COLOR = '#6366f1';

/** Boş çubuk/halka zemini — her iki temada okunur. */
export const TRACK_COLOR = 'rgba(148,163,184,0.25)';

/** "₺12.480" — tam sayıya yuvarlar, Türkçe binlik ayırıcı kullanır. */
export const formatCurrency = (value: number): string =>
  `₺${Math.round(value).toLocaleString('tr-TR')}`;

/** Gün sayısı: tam sayıysa "12", kesirliyse (yarım günlük izin) "1,5". */
export const formatDayCount = (value: number): string =>
  Number.isInteger(value) ? String(value) : value.toFixed(1).replace('.', ',');

/** Saat sayısı, en fazla 1 ondalık: "126,5". */
export const formatHourNumber = (value: number): string =>
  (Math.round(value * 10) / 10).toLocaleString('tr-TR', { maximumFractionDigits: 1 });

/** "+%12" / "−%5" / "%0". */
export const formatPercentDelta = (pct: number): string => {
  const rounded = Math.round(pct);
  if (rounded === 0) return '%0';
  return `${rounded > 0 ? '+' : '−'}%${Math.abs(rounded)}`;
};

/** Doluluk renği: sınıra yaklaştıkça maviden kehribara, aşılınca kırmızıya. */
export const limitColor = (percent: number): string => {
  if (percent > 100) return '#dc2626';
  if (percent >= 80) return '#f59e0b';
  return '#2563eb';
};
