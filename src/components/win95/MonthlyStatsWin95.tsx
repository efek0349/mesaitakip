import React from 'react';
import { Frame, Button } from '@react95/core';
import { formatHours, TURKISH_MONTHS, getTurkishDayName } from '../../utils/dateUtils';
import { YEARLY_LIMIT_HOURS } from '../../constants';
import { useMonthlyStatsLogic } from '../../hooks/useMonthlyStatsLogic';
import { formatShortDate } from '../../utils/advanceUtils';

interface MonthlyStatsWin95Props {
  currentDate: Date;
  onOpenSettings: () => void;
  onOpenDataBackup: () => void;
}

/**
 * MonthlyStatsWin95 — aylık özet panelinin Win95 görünümü.
 *
 * Tasarım kararı: orijinal Tailwind versiyonu gradient kartlar ("Mesai
 * Kartı" mavi, "Net Kazanç Kartı" yeşil gradient) kullanıyordu. Win95'te
 * bunun karşılığı: iki Frame paneli yan yana, boxShadow "out" ile kabarık
 * panel hissi, sayısal değerler net/kalın yazı tipiyle vurgulanmış.
 * Detay bölümleri (Mesai Dökümü / Kıdem Tazminatı) Win95 Button ile
 * açılıp kapanan basit toggle panelleri.
 */
export const MonthlyStatsWin95: React.FC<MonthlyStatsWin95Props> = ({ currentDate }) => {
  const {
    isLoading,
    year, month,
    monthlyTotal, yearlyTotal, isOverLimit,
    overtimeStats, allowanceData, severanceData, noticePayData,
    annualLeaveInfo, upcomingHolidays,
    bonus, salaryBase,
    currentTesRate, tesDeduction,
    netOvertimePayment, netOvertimeHours, overtimeTax,
    attachmentRate, attachmentDeduction, finalEarnings,
    advanceTotal, advanceCount, advanceDueLines,
    settings,
    showLimitInfo, setShowLimitInfo,
    showSeveranceDetails, setShowSeveranceDetails,
    showOvertimeDetails, setShowOvertimeDetails,
    showLeaveHolidayDetails, setShowLeaveHolidayDetails,
  } = useMonthlyStatsLogic(currentDate);

  if (isLoading) {
    return (
      <div style={{ padding: 8 }}>
        <p style={{ fontSize: '0.6875rem', textAlign: 'center', padding: 16, color: '#1a1a1a' }}>Yükleniyor...</p>
      </div>
    );
  }

  const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  // Avans tutarları kuruşlu olabilir (taksit bölünmesi); satır toplamı başlıktaki toplamla tutsun diye 2 haneye kadar gösterilir.
  const fmt2 = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

  return (
    // Kendi pencere çerçevesi YOK — App.tsx'teki tek "Mesai Takip" ana
    // penceresinin doğrudan içeriği olarak render edilir (CalendarWin95 ile
    // aynı gri zeminde, takvimin altında). Tüm metin renkleri burada
    // EXPLICIT olarak belirtiliyor (#1a1a1a) — varsayılan/tema renklerine
    // güvenmek, açık temada "arka planın yazısı gibi" okunmaz beyaz metin
    // sorununa yol açıyordu.
    <div>
      <div style={{ fontSize: '0.8125rem', fontWeight: 700, marginBottom: 8, color: '#1a1a1a' }}>
        {TURKISH_MONTHS[month]} {year} Özeti
      </div>

      {/* İki panel: Mesai + Net Kazanç */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
        <Frame boxShadow="in" style={{ padding: 6, color: '#1a1a1a' }}>
          <div style={{ fontSize: '0.5625rem', fontWeight: 700, marginBottom: 4 }}>TOPLAM MESAİ</div>
          <div style={{ fontSize: '1rem', fontWeight: 700, textAlign: 'right', marginBottom: 6 }}>{formatHours(monthlyTotal)}</div>

          {overtimeStats.mahsup.hours > 0 && (
            <div style={{ fontSize: '0.5625rem', marginBottom: 4, borderTop: '1px dashed #868a8e', paddingTop: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Mahsup</span>
                <span>-{formatHours(overtimeStats.mahsup.hours)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                <span>Kalan</span>
                <span>{formatHours(netOvertimeHours)}</span>
              </div>
            </div>
          )}

          <Button
            onClick={() => setShowLimitInfo(true)}
            style={{ width: '100%', fontSize: '0.5625rem', padding: '4px 2px', marginBottom: 4 }}
          >
            {formatHours(yearlyTotal).replace(' s', 's')} (Yıllık) {isOverLimit ? '⚠' : ''}
          </Button>

          <div style={{ fontSize: '0.5625rem' }}>{allowanceData.netTotalWorkingDays} İş Günü</div>
        </Frame>

        <Frame boxShadow="in" style={{ padding: 6, color: '#1a1a1a' }}>
          <div style={{ fontSize: '0.5625rem', fontWeight: 700, marginBottom: 4 }}>NET KAZANÇ</div>
          <div style={{ fontSize: '1rem', fontWeight: 700, textAlign: 'right', marginBottom: 6 }}>₺{fmt(finalEarnings)}</div>

          <div style={{ fontSize: '0.5625rem', display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Mesai (Net)</span>
              <span style={{ fontWeight: 700 }}>₺{fmt(netOvertimePayment)}</span>
            </div>
            {allowanceData.total > 0 && settings.showMealInExport && (
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #868a8e', paddingTop: 2 }}>
                <span>Yol/Yem</span>
                <span style={{ fontWeight: 700 }}>₺{fmt(allowanceData.total)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #868a8e', paddingTop: 2 }}>
              <span>Maaş</span>
              <span style={{ fontWeight: 700 }}>₺{fmt(salaryBase)}</span>
            </div>
            {bonus > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #868a8e', paddingTop: 2 }}>
                <span>Prim</span>
                <span style={{ fontWeight: 700 }}>₺{fmt(bonus)}</span>
              </div>
            )}
            {overtimeStats.leave.hours > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #868a8e', paddingTop: 2 }}>
                <span>İzin</span>
                <span style={{ fontWeight: 700 }}>-₺{fmt(overtimeStats.leave.deduction)}</span>
              </div>
            )}
            {tesDeduction > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #868a8e', paddingTop: 2 }}>
                <span>TES (%{currentTesRate})</span>
                <span style={{ fontWeight: 700 }}>-₺{fmt(tesDeduction)}</span>
              </div>
            )}
            {attachmentDeduction > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #868a8e', paddingTop: 2 }}>
                <span>HACİZ (%{attachmentRate})</span>
                <span style={{ fontWeight: 700 }}>-₺{fmt(attachmentDeduction)}</span>
              </div>
            )}
            {overtimeTax && (
              <div style={{ borderTop: '1px dashed #868a8e', paddingTop: 2 }} data-testid="vergi-blogu">
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>{(settings.overtimeTaxFromNet ?? true) ? 'VERGİ (bordro karşılığı)' : 'VERGİ (mesaiden)'}</span>
                  <span style={{ fontWeight: 700 }}>{(settings.overtimeTaxFromNet ?? true) ? '' : '-'}₺{overtimeTax.total.toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</span>
                </div>
                <div style={{ paddingLeft: 12, marginTop: 2, fontSize: '0.5625rem' }}>
                  {([['Brüt karşılığı', overtimeTax.gross], ['SGK', -overtimeTax.sgk], ['İşsizlik', -overtimeTax.unemployment], ['Gelir vergisi', -overtimeTax.incomeTax], ['Damga vergisi', -overtimeTax.stampTax]] as const).map(([label, value]) => (
                    <div key={label} style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{label}</span>
                      <span>{value < 0 ? '-' : ''}₺{Math.abs(value).toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {/* AVANS — kartın HER ZAMAN en alt bloğu (haciz vb. ne olursa olsun). Üstte toplam, altında her avans
                ayrı satır: tarih · tutar [kaçıncı/toplam taksit]. Taksitliler önce, taksitsizler sonra. */}
            {advanceTotal > 0 && (
              <div style={{ borderTop: '1px dashed #868a8e', paddingTop: 2 }} data-testid="avans-blogu">
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>AVANS{advanceCount > 1 ? ` (${advanceCount})` : ''}</span>
                  <span style={{ fontWeight: 700 }}>-₺{fmt2(advanceTotal)}</span>
                </div>
                <div style={{ paddingLeft: 12, marginTop: 2, fontSize: '0.5625rem' }}>
                  {advanceDueLines.map((line) => (
                    <div key={line.id} style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{formatShortDate(line.date)}</span>
                      <span>
                        -₺{fmt2(line.amountDue)}
                        {line.installmentCount > 1 ? ` [${line.installmentIndex}/${line.installmentCount}]` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Frame>
      </div>

      {/* İlerleme çubuğu */}
      <Frame boxShadow="in" style={{ padding: 6, color: '#1a1a1a', marginBottom: 8 }}>
        <div style={{ position: 'relative', height: 16, border: '1px solid #868a8e', marginBottom: 4 }}>
          <div style={{
            height: '100%',
            width: `${Math.min(100, allowanceData.completionPercentage)}%`,
            backgroundColor: '#000e7a',
          }} />
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.5625rem', fontWeight: 700, color: '#ffffff', textShadow: '0 0 2px rgba(0,0,0,0.8)' }}>
            {allowanceData.totalRequiredHours} / {Math.round(allowanceData.workedHoursOnStandardDays)} SAAT
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.5625rem', fontWeight: 700 }}>
          <span>ÇALIŞMA GÜNÜ: {allowanceData.workedDays}</span>
          <span>%{Math.round(allowanceData.completionPercentage)}</span>
        </div>
      </Frame>

      {/* Detay sekmeleri */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
        <Button
          onClick={() => { setShowOvertimeDetails(!showOvertimeDetails); setShowSeveranceDetails(false); setShowLeaveHolidayDetails(false); }}
          style={{
            flex: 1, fontSize: '0.625rem', padding: '6px 4px',
            backgroundColor: showOvertimeDetails ? '#000e7a' : undefined,
            color: showOvertimeDetails ? '#ffffff' : '#1a1a1a',
          }}
        >
          Mesai Detay {showOvertimeDetails ? '▲' : '▼'}
        </Button>
        {settings.showSeverancePay && severanceData?.eligible && (
          <Button
            onClick={() => { setShowSeveranceDetails(!showSeveranceDetails); setShowOvertimeDetails(false); setShowLeaveHolidayDetails(false); }}
            style={{
              flex: 1, fontSize: '0.625rem', padding: '6px 4px',
              backgroundColor: showSeveranceDetails ? '#000e7a' : undefined,
              color: showSeveranceDetails ? '#ffffff' : '#1a1a1a',
            }}
          >
            Kıdem Tazm. {showSeveranceDetails ? '▲' : '▼'}
          </Button>
        )}
        <Button
          onClick={() => { setShowLeaveHolidayDetails(!showLeaveHolidayDetails); setShowOvertimeDetails(false); setShowSeveranceDetails(false); }}
          style={{
            flex: 1, fontSize: '0.625rem', padding: '6px 4px',
            backgroundColor: showLeaveHolidayDetails ? '#000e7a' : undefined,
            color: showLeaveHolidayDetails ? '#ffffff' : '#1a1a1a',
          }}
        >
          İzin &amp; Tatil {showLeaveHolidayDetails ? '▲' : '▼'}
        </Button>
      </div>

      {/* Mesai dökümü */}
      {showOvertimeDetails && (
        <Frame boxShadow="in" style={{ padding: 6, color: '#1a1a1a', marginBottom: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {overtimeStats.normal.hours > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.625rem' }}>
              <span>Haftaiçi Mesailer ({settings.weekdayMultiplier}x)</span>
              <span style={{ fontWeight: 700 }}>{formatHours(overtimeStats.normal.hours)} / ₺{fmt(overtimeStats.normal.payment)}</span>
            </div>
          )}
          {overtimeStats.sunday.hours > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.625rem' }}>
              <span>Pazar Mesaileri ({settings.sundayMultiplier}x)</span>
              <span style={{ fontWeight: 700 }}>{formatHours(overtimeStats.sunday.hours)} / ₺{fmt(overtimeStats.sunday.payment)}</span>
            </div>
          )}
          {overtimeStats.holiday.hours > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.625rem' }}>
              <span>Dini &amp; Resmi Tatil ({settings.holidayMultiplier}x)</span>
              <span style={{ fontWeight: 700 }}>{formatHours(overtimeStats.holiday.hours)} / ₺{fmt(overtimeStats.holiday.payment)}</span>
            </div>
          )}
          {overtimeStats.mahsup.hours > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.625rem' }}>
              <span>Mesaiden Mahsup</span>
              <span style={{ fontWeight: 700 }}>{formatHours(overtimeStats.mahsup.hours)} / -₺{fmt(overtimeStats.mahsup.payment)}</span>
            </div>
          )}
          {overtimeStats.leave.hours > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.625rem' }}>
              <span>Ücretsiz İzin / Kesinti</span>
              <span style={{ fontWeight: 700 }}>{formatHours(overtimeStats.leave.hours)} / -₺{fmt(overtimeStats.leave.deduction)}</span>
            </div>
          )}
          {overtimeStats.normal.hours === 0 && overtimeStats.sunday.hours === 0 && overtimeStats.holiday.hours === 0 && overtimeStats.leave.hours === 0 && (
            <p style={{ fontSize: '0.625rem', textAlign: 'center', padding: 8 }}>Henüz mesai kaydı bulunmuyor</p>
          )}
        </Frame>
      )}

      {/* Kıdem tazminatı detayı */}
      {showSeveranceDetails && severanceData && (
        <Frame boxShadow="in" style={{ padding: 6, color: '#1a1a1a', marginBottom: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.625rem' }}>
            <span>Kıdem Detayları</span>
            <span style={{ fontWeight: 700 }}>{severanceData.years} YIL</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.625rem', borderTop: '1px dashed #868a8e', paddingTop: 4 }}>
            <span>Yıllık Tutar</span>
            <span style={{ fontWeight: 700 }}>₺{fmt(severanceData.netSeverance)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.5625rem', borderTop: '1px dashed #868a8e', paddingTop: 4 }}>
            <span>Damga Vergisi Kesintisi</span>
            <span>-₺{severanceData.totalStampTax.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          {noticePayData && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.625rem', borderTop: '1px dashed #868a8e', paddingTop: 4 }}>
              <span>İhbar Tazm. ({noticePayData.noticeWeeks} Hafta, Net)</span>
              <span style={{ fontWeight: 700 }}>₺{fmt(noticePayData.netNoticePay)}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.6875rem', fontWeight: 700, borderTop: '1px solid #868a8e', paddingTop: 4 }}>
            <span>Toplam Net (Kıdem + İhbar)</span>
            <span>₺{fmt(severanceData.totalNetSeverance + (noticePayData?.netNoticePay || 0))}</span>
          </div>
        </Frame>
      )}

      {/* İzin & Tatil özeti */}
      {showLeaveHolidayDetails && (
        <Frame boxShadow="in" style={{ padding: 6, color: '#1a1a1a', marginBottom: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: '0.625rem', fontWeight: 700 }}>Yıllık İzin</div>
          {annualLeaveInfo ? (
            <Frame boxShadow="out" style={{ padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontSize: '0.625rem' }}>
                <span style={{ opacity: 0.7 }}>HAK EDİLEN </span>
                <span style={{ fontWeight: 700 }}>{annualLeaveInfo.entitledDays} gün</span>
              </span>
              <span style={{ fontSize: '0.625rem' }}>
                <span style={{ opacity: 0.7 }}>KALAN </span>
                <span style={{ fontWeight: 700, color: annualLeaveInfo.remainingDays < 0 ? '#aa0000' : undefined }}>
                  {annualLeaveInfo.remainingDays} gün
                </span>
              </span>
            </Frame>
          ) : (
            <Frame boxShadow="out" style={{ padding: 6, fontSize: '0.5625rem', textAlign: 'center' }}>
              ℹ Yıllık izin bilgisi için Ayarlar &gt; Kıdem sekmesinden işe giriş tarihini girin.
            </Frame>
          )}

          <div style={{ fontSize: '0.5625rem', fontWeight: 700, borderTop: '1px dashed #868a8e', paddingTop: 4 }}>Yaklaşan Tatiller</div>
          {upcomingHolidays.length > 0 ? (
            upcomingHolidays.map(h => (
              <div key={h.date} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.625rem' }}>
                <span>
                  <span style={!h.isWorkday ? { opacity: 0.55 } : undefined}>
                    {h.isWorkday ? (h.type === 'religious' ? '☪' : '★') : '⚠'}
                  </span>
                  {' '}
                  <span style={!h.isWorkday ? { fontStyle: 'italic', opacity: 0.55 } : undefined}>{h.name}</span>
                  {!h.isWorkday && (
                    <span style={{ fontSize: '0.5rem', opacity: 0.55 }}> ({getTurkishDayName(h.dayOfWeek)})</span>
                  )}
                </span>
                <span style={{ fontWeight: 700, flexShrink: 0, marginLeft: 6 }}>
                  {h.daysUntil === 0 ? 'Bugün' : h.daysUntil === 1 ? 'Yarın' : `${h.daysUntil} gün`}
                </span>
              </div>
            ))
          ) : (
            <p style={{ fontSize: '0.625rem', textAlign: 'center', padding: 4 }}>Yaklaşan tatil bulunmuyor.</p>
          )}
        </Frame>
      )}

      {/* Yasal sınır bilgi modalı — gerçek bir Win95 pencere görünümü:
          TitleBar + beyaz zemin + gri çerçeve, "açılmış bir pencere" hissi
          için. Önceki halinde Frame'in arka planı belirsiz/şeffaf kalıyordu. */}
      {showLimitInfo && (
        <div
          style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}
          onClick={() => setShowLimitInfo(false)}
        >
          <div
            style={{ width: 260, border: '2px solid #868a8e', backgroundColor: '#ffffff', boxShadow: '2px 2px 6px rgba(0,0,0,0.4)' }}
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
          >
            <div style={{ backgroundColor: '#000e7a', color: '#ffffff', padding: '4px 8px', fontSize: '0.6875rem', fontWeight: 700 }}>
              Yasal Sınır
            </div>
            <div style={{ padding: 16, textAlign: 'center' }}>
              <p style={{ fontSize: '0.6875rem', marginBottom: 12, color: '#1a1a1a' }}>
                İş Kanunu'nun 41'nci maddesinde, yıllık fazla çalışma süresinin bir yılda <b>{YEARLY_LIMIT_HOURS} saati</b> aşamayacağı belirtilmiştir!
              </p>
              <Button onClick={() => setShowLimitInfo(false)} style={{ width: '100%', color: '#1a1a1a' }}>ANLADIM</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
