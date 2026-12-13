import React from 'react';
import { Frame, TitleBar } from '@react95/core';
import { Calendar } from '../Calendar';
import { MonthlyStats } from '../MonthlyStats';
import { Win95Shell } from './Win95Shell';
import { MonthWarningModalWin95 } from './MonthWarningModalWin95';
import { EmptyDataNoticeWin95 } from './EmptyDataNoticeWin95';
import type { UiTheme } from '../../types/theme';
// React95 global stilleri bu chunk ile birlikte gelir (bkz. win95Styles.ts).
import './win95Styles';

interface Win95AppProps {
  settings: { firstName: string; lastName: string };
  appIconSrc: string;
  setCalendarFitBounds: (el: HTMLDivElement | null) => void;
  calendarFitOuterRef: (el: HTMLDivElement | null) => void;
  calendarFitInnerRef: (el: HTMLDivElement | null) => void;
  calendarFitOuterHeight: number | null;
  calendarFitScale: number;
  currentDate: Date;
  onDateChange: (date: Date) => void;
  onDateClick: (date: Date) => void;
  onOpenSettings: () => void;
  onOpenDataBackup: () => void;
  onShareMonthlyStats: () => void;
  onClearMonthlyStats: () => void;
  onOpenBilgi: () => void;
  onOpenAbout: () => void;
  onOpenYearlyStats: () => void;
  hasData: boolean;
  uiTheme: UiTheme;
  onSetUiTheme: (theme: UiTheme) => void;
  /** Tema-bağımsız ortak modaller (OvertimeModal, Settings, Toast, ...). */
  sharedModals: React.ReactNode;
  monthWarningLabel: string | null;
  onResolveMonthWarning: (confirmed: boolean) => void;
  emptyDataNotice: { open: boolean; dismiss: () => void };
}

/**
 * Win95 ana görünümü — App.tsx'ten AYRI, lazy yüklenen bir modül.
 *
 * Neden ayrı modül: `@react95/core` (Frame/TitleBar) JS + CSS'i ve tüm Win95
 * alt bileşenleri yalnızca bu tema seçiliyken indirilsin diye. Varsayılan
 * görünüm Windows 11 / Klasik olduğundan, çoğu açılışta bu paket hiç yüklenmez.
 *
 * Bu bileşen App.tsx'teki tüm paylaşılan state/hook'ları PROP olarak alır; veri
 * ve hesaplama mantığı hâlâ App.tsx'te (tek doğruluk kaynağı) durur.
 */
export const Win95App: React.FC<Win95AppProps> = ({
  settings,
  appIconSrc,
  setCalendarFitBounds,
  calendarFitOuterRef,
  calendarFitInnerRef,
  calendarFitOuterHeight,
  calendarFitScale,
  currentDate,
  onDateChange,
  onDateClick,
  onOpenSettings,
  onOpenDataBackup,
  onShareMonthlyStats,
  onClearMonthlyStats,
  onOpenBilgi,
  onOpenAbout,
  onOpenYearlyStats,
  hasData,
  uiTheme,
  onSetUiTheme,
  sharedModals,
  monthWarningLabel,
  onResolveMonthWarning,
  emptyDataNotice,
}) => {
  return (
    // ÖNEMLİ: position: 'relative' KASITLI eklendi. React95'in TaskBar'ı
    // kendi içinde `position: fixed; bottom: 0px` kullanıyor (gerçek
    // kaynak kodundan doğrulandı) — normalde bu, TaskBar'ı GERÇEK VIEWPORT
    // tabanına sabitler, mobil tarayıcı/Android'in adres çubuğu, navigasyon
    // çubuğu (gesture bar) gibi dinamik UI elemanlarıyla çakışabilir
    //
    // CSS'in temel kuralı: `position: fixed` bir element, en yakın
    // "positioned" (static OLMAYAN position değerine sahip) ebeveynine
    // göre konumlanır — eğer hiç yoksa viewport'a göre konumlanır. Bu
    // dış div'e `position: relative` vererek, TaskBar'ın fixed
    // davranışını GERÇEK VIEWPORT'TAN ALIP bu kapsayıcının sınırlarına
    // (height: 100dvh, safe-area padding'leri dahil) bağlıyoruz. Artık
    // TaskBar her zaman BU kapsayıcının en altında durur, Android'in
    // navigasyon çubuğunun gerçek davranışından etkilenmez.
    <div className="win95-desktop h-screen-dynamic flex flex-col" style={{ position: 'relative' }}>
      {/* Ana Program Penceresi — eski header+içerik alanının Win95 karşılığı.
          pt-[env(safe-area-inset-top)] mobil çentik/status bar payı için korunuyor. */}
      <div
        className="flex-1 overflow-hidden flex flex-col min-h-0 p-1"
        style={{ paddingTop: 'max(4px, env(safe-area-inset-top))' }}
      >
        {/* ÖNEMLİ: Frame'in kendi CSS sprinkle sistemi `display` özelliğini
            bir custom property üzerinden kontrol ediyor — Tailwind'in
            `flex flex-col` class'ları Frame'e doğrudan verildiğinde CSS
            yükleme sırasına bağlı olarak ezilebiliyordu, bu da Frame'in
            içeriğinin (TitleBar + scroll alanı) flex değil normal blok
            akışında dizilmesine, ve içeriğin SINIRSIZ BÜYÜMESİNE yol
            açıyordu (TaskBar'ı ekran dışına itiyordu). Çözüm: Frame'i
            SADECE görsel kabuk (kenarlık/gölge) olarak kullanıp, gerçek
            flex/overflow kontrolünü native div'lere veriyoruz — Frame'in
            kendi layout davranışına hiç güvenmiyoruz. */}
        <Frame
          boxShadow="out"
          bgColor="material"
          className="win95-window-enter"
          style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}
        >
          <div style={{ flexShrink: 0 }}>
            <TitleBar
              title={
                (settings.firstName || settings.lastName)
                  ? `Mesai Takip — ${settings.firstName} ${settings.lastName}`.trim()
                  : 'Mesai Takip'
              }
              icon={
                <span className="win95-titlebar-icon">
                  <img
                    src={appIconSrc}
                    alt=""
                    className="w-4 h-4"
                    style={{ imageRendering: 'pixelated' }}
                  />
                </span>
              }
            />
          </div>

          {/* İçerik alanı — explicit arka plan rengi (#c3c7cb, Win95'in
              klasik pencere gövdesi grisi) ki Calendar/MonthlyStats kendi
              arka planlarını taşımadan bu zemin üzerinde doğru görünsün.
              flexBasis: 0 ÖNEMLİ — flex-grow'un doğru hesaplanması için
              (içerik boyutuna göre değil, kalan alana göre büyüsün).
              ÖNEMLİ: Bu div artık KENDİSİ scroll OLMUYOR (eskiden
              overflowY: 'auto' idi) — Takvim böylece kayan alanın
              DIŞINDA kalıyor, "sticky" pozisyonlamaya bağımlı olmadan
              gerçek anlamda sabit duruyor. Kayan TEK alan aşağıdaki
              Ay Özetleri sütunu. */}
          <div
            ref={setCalendarFitBounds}
            style={{
              flex: '1 1 0',
              minHeight: 0,
              padding: 8,
              backgroundColor: '#c3c7cb',
            }}
            className="flex flex-col landscape:flex-row gap-3 overflow-hidden"
          >
            {/* Takvim: SABİT — kaymaz, scrollbar açmaz. Kapladığı GERÇEK
                alana (yukarıdaki `calendarFitBounds` ile JS ile
                ölçülüyor: portrait'te bu alanın %56'sı, landscape'te
                sütunun tam yüksekliği) sığmıyorsa `useAutoFitScale` ile
                görsel olarak KÜÇÜLTÜLÜR (asla büyütülmez, asla scroll
                etmez). */}
            <div
              ref={calendarFitOuterRef}
              style={{ height: calendarFitOuterHeight ?? undefined, overflow: 'hidden' }}
              className="flex-shrink-0 landscape:basis-1/2"
            >
              <div
                ref={calendarFitInnerRef}
                style={{ transform: `scale(${calendarFitScale})`, transformOrigin: 'top center' }}
              >
                <Calendar
                  currentDate={currentDate}
                  onDateChange={onDateChange}
                  onDateClick={onDateClick}
                  win95Enabled={true}
                />
              </div>
            </div>
            {/* Ay Özetleri: TEK kayan alan — kıdem/mesai/izin detayları
                açıldığında sadece burası uzar ve kayar, Takvim etkilenmez. */}
            <div className="flex-1 min-h-0 landscape:basis-1/2 overflow-y-auto">
              <MonthlyStats
                currentDate={currentDate}
                onOpenSettings={onOpenSettings}
                onOpenDataBackup={onOpenDataBackup}
                win95Enabled={true}
              />
            </div>
          </div>
        </Frame>
      </div>

      {sharedModals}

      {/* Win95'e özel modaller — Tailwind/ortak modallerden AYRI tutuluyor ki
          react95'e bağımlılıkları ana pakete girmesin. */}
      {monthWarningLabel !== null && (
        <MonthWarningModalWin95
          isOpen={true}
          monthLabel={monthWarningLabel}
          onConfirm={() => onResolveMonthWarning(true)}
          onCancel={() => onResolveMonthWarning(false)}
        />
      )}
      {emptyDataNotice.open && <EmptyDataNoticeWin95 onConfirm={emptyDataNotice.dismiss} />}

      {/* TaskBar rezerve alanı — DÜZELTME NOTU: Bu div'in `position:
          'relative'` olması TaskBar'ın konumunu HİÇ etkilemiyor. CSS
          kuralı: `position:fixed` bir eleman, yalnızca `position:relative`
          değil, `transform`/`filter`/`perspective`/`will-change` gibi yeni
          bir "containing block" yaratan bir özelliğe sahip ata elemanlara
          göre konumlanır — sade bir `position:relative` bunu sağlamaz.
          TaskBar (react95 kaynağı: `<Frame position="fixed" bottom="0px">`)
          dolayısıyla GERÇEK VIEWPORT'a göre sabitleniyor, bu div'e göre
          değil. Bu div'in TEK gerçek işlevi: flex sütun düzeninde TaskBar'ın
          kapladığı kadar (28px + güvenli alan) boşluk AYIRMAK, böylece
          üstteki içerik TaskBar'ın altında kalıp görünmez olmuyor.

          Gerçek Android gesture-navigasyon güvenli alanı düzeltmesi artık
          Win95Shell.tsx + win95-overrides.css'te (`win95-taskbar-safe-area`
          / `win95-taskbar-safe-area-filler`, `transform: translateY(...)`)
          uygulanıyor — orada `--win95-taskbar-safe-bottom` adlı TEK bir
          CSS custom property, hem CSS `env(safe-area-inset-bottom, 0px)`
          hem de androidUtils.ts'nin JS ile hesapladığı `--nav-bar-height`
          değişkeninin BÜYÜĞÜNÜ (`max()`) tutuyor.

          DÜZELTME (bkz. rapor: Android 16 / LineageOS'ta ana ekranın
          TaskBar'ın ALTINA sarkması): Buradaki paddingBottom eskiden AYNI
          `max(...)` ifadesini fallback'siz `env(safe-area-inset-bottom)`
          ile elle TEKRAR yazıyordu. İki yerde aynı hesabı iki farklı
          şekilde (biri env() fallback'li, biri fallback'siz) yazmak,
          bazı WebView'lerde ikisinin farklı sonuç vermesine yol
          açabiliyordu: TaskBar doğru miktar kadar yukarı kayarken, bu
          div'in payı o miktarı rezerve edemiyor, üstteki pencere flex-1
          ile o boşluğu da kendine katıp TaskBar'ın ARKASINA/ALTINA doğru
          büyüyordu (Android 13'te ikisi çakışarak aynı sonucu verdiği
          için sorun görünmüyordu). Artık ikisi de TEK bir ortak
          `--win95-taskbar-safe-bottom` değişkenini okuyor — aynı sayı,
          aynı anda, iki yerde de garanti ediliyor, formüller ayrışamaz. */}
      <div
        style={{
          position: 'relative',
          paddingBottom: 'var(--win95-taskbar-safe-bottom, 0px)',
          // ÖNEMLİ DÜZELTME: Bu proje `box-sizing: border-box` kullanıyor
          // (Tailwind preflight). border-box modelinde `min-height`,
          // padding'i İÇİNE alır — padding'in ÜSTÜNE eklemez. Yani
          // `minHeight: 28` + `paddingBottom: 24` yazıldığında, tarayıcı
          // toplam kutuyu `max(28, 0+24)=28` olarak hesaplıyor; padding
          // (24) min-height'ı (28) geçmediği için TÜM güvenli alan payı
          // sessizce yutuluyor ve kutunun toplam yüksekliği hep 28px'de
          // kalıyor — ana pencere de bu "kayıp" 24px'in içine akıp
          // TaskBar'ın üstüne/arkasına biniyordu (bkz. rapor: Android 16 /
          // LineageOS'ta ana ekranın TaskBar'a gömülmesi). Android 13'te
          // güvenli alan payı 28'den büyük çıktığı için (`max(28,0+48)=48`)
          // bu tuzağa hiç girilmiyordu, o yüzden sorun görünmüyordu.
          //
          // ÇÖZÜM: min-height'ı, güvenli alan payını da İÇİNDE barındıran
          // TEK bir toplam olarak ifade ediyoruz (`calc(28px + pay)`).
          // Böylece hangi box-sizing modeli kullanılırsa kullanılsın,
          // kutunun toplam yüksekliği her zaman en az "TaskBar (28px) +
          // güvenli alan payı" olmak zorunda — payın min-height'a "yenilip"
          // yutulması artık mümkün değil.
          minHeight: 'calc(28px + var(--win95-taskbar-safe-bottom, 0px))',
        }}
        className="flex-shrink-0"
      >
        <Win95Shell
          onOpenDataBackup={onOpenDataBackup}
          onOpenSettings={onOpenSettings}
          onShareMonthlyStats={onShareMonthlyStats}
          onClearMonthlyStats={onClearMonthlyStats}
          onOpenBilgi={onOpenBilgi}
          onOpenAbout={onOpenAbout}
          onOpenYearlyStats={onOpenYearlyStats}
          canShare={hasData}
          canClear={hasData}
          uiTheme={uiTheme}
          onSetUiTheme={onSetUiTheme}
        />
      </div>
    </div>
  );
};
