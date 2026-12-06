import React, { useState, useCallback, useMemo, lazy, Suspense } from 'react';
import { MonthWarningModalWin95 } from './components/win95/MonthWarningModalWin95';
import { EmptyDataNoticeWin95 } from './components/win95/EmptyDataNoticeWin95';
import { EmptyDataNoticeTailwind } from './components/EmptyDataNoticeTailwind';
import { useEmptyDataNotice } from './hooks/useEmptyDataNotice';
import { useDepsChanged } from './hooks/useDepsChanged';
import { Frame, TitleBar, ProgressBar } from '@react95/core';
import { Calendar } from './components/Calendar';
import { MonthlyStats } from './components/MonthlyStats';
import { Toast } from './components/Toast';
import { ActionIcons } from './components/ActionIcons';
import { Win95Shell } from './components/win95/Win95Shell';
import { Win11Shell } from './components/win11/Win11Shell';
import { Settings as SettingsIcon } from 'lucide-react';
import { getAppIconSrc } from './utils/appIcon';
import { useOvertimeData } from './hooks/useOvertimeData';
import { syncPendingWidgetEntries } from './hooks/useOvertimeData';
import { useSalarySettings } from './hooks/useSalarySettings';
import { useHolidays } from './hooks/useHolidays';
import { useTheme } from './hooks/useTheme';
import { useAutoBackup } from './hooks/useAutoBackup';
import { useUpdateCheck } from './hooks/useUpdateCheck';
import { useAutoFitScale } from './hooks/useAutoFitScale';
import { useRatesSync } from './hooks/useRatesSync';
import { TURKISH_MONTHS, getDateKey } from './utils/dateUtils';
import { syncReminderExclusions } from './utils/reminderExclusions';
import { shareText, generateShareableSummaryText } from './utils/fileUtils';
import { showToast } from './utils/toastUtils';
import { googleDriveService } from './utils/googleDriveService';
import { Browser } from '@capacitor/browser';
import { Dialog } from '@capacitor/dialog';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';

// Hızlı mesai kısayolu (PWA "Hızlı Mesai Ekle" / native widget) algılanır
// algılanmaz OvertimeModal'ın kod parçasını (chunk) HEMEN, React henüz onu
// render etmeye çalışmadan ÖNCE indirmeye başlıyoruz — böylece React
// gerçekten render etmeye çalıştığında chunk büyük ihtimalle zaten
// önbellekte oluyor, Suspense'in ağ beklemesi ortadan kalkıyor. (Vite'ın
// dynamic import() önbelleği modül URL'sine göredir, aynı import()'u iki
// kere çağırmak güvenlidir/bedavadır.)
const preloadOvertimeModal = () => import('./components/OvertimeModal');

const isQuickOvertimeIntent = () =>
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('action') === 'quick-overtime';

if (isQuickOvertimeIntent()) {
  preloadOvertimeModal();
}

const OvertimeModal = lazy(() => import('./components/OvertimeModal').then(m => ({ default: m.OvertimeModal })));
const Settings = lazy(() => import('./components/Settings').then(m => ({ default: m.Settings })));
const AboutModal = lazy(() => import('./components/AboutModal').then(m => ({ default: m.AboutModal })));
const DataBackupModal = lazy(() => import('./components/DataBackupModal').then(m => ({ default: m.DataBackupModal })));
const UpdateModal = lazy(() => import('./components/UpdateModal').then(m => ({ default: m.UpdateModal })));
const BilgiModal = lazy(() => import('./components/BilgiModal').then(m => ({ default: m.BilgiModal })));

const App: React.FC = () => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [visualProgress, setVisualProgress] = useState(0);
  const [isFullyReady, setIsFullyReady] = useState(false);

  // Takvimi kapladığı GERÇEK alana otomatik sığdırmak için (scrollbar
  // açmak yerine gerekirse görsel olarak küçültür) — `calendarFitBounds`
  // Takvim+Ay Özetleri'ni birlikte tutan ortak flex kapsayıcıya bağlanıyor,
  // ölçüm o kapsayıcının GERÇEK piksel yüksekliği üzerinden yapılıyor
  // (CSS vh/% yerine — TitleBar/Header/TaskBar kromunu doğru dışlamak
  // ve flex zincirindeki "definite height" belirsizliklerinden etkilenmemek
  // için). Callback-ref (state) kullanılıyor ki Win95 ⇄ normal görünüm
  // geçişinde (DOM tamamen yeniden mount olduğunda) da doğru elemente
  // yeniden bağlanabilsin. Aşağıda hem Win95 hem Tailwind görünümünde
  // aynı hook örneği kullanılıyor (aynı anda sadece biri render edildiği
  // için sorun yok).
  const [calendarFitBounds, setCalendarFitBounds] = useState<HTMLDivElement | null>(null);
  const {
    outerRef: calendarFitOuterRef,
    innerRef: calendarFitInnerRef,
    scale: calendarFitScale,
    outerHeight: calendarFitOuterHeight,
  } = useAutoFitScale({ bounds: calendarFitBounds, heightRatio: 0.56 });

  const { isLoaded: dataLoaded, monthlyData, clearMonthData, hasMonthData, getMonthlyEntries } = useOvertimeData();
  const emptyDataNotice = useEmptyDataNotice(dataLoaded, monthlyData);
  const { isLoaded: salaryLoaded, settings, updateSettings, getSalaryForDate } = useSalarySettings();
  useRatesSync(settings, updateSettings, salaryLoaded);

  // Visual Progress Logic
    React.useEffect(() => {
    let timer: number;
    const updateProgress = () => {
      setVisualProgress(prev => {
        if (prev < 90) {
          // Faster progress
          return Math.min(100, prev + Math.random() * 15); // 100'ü aşmasın
        } else if (dataLoaded && salaryLoaded) {
          if (prev >= 100) {
            clearInterval(timer);
            setTimeout(() => setIsFullyReady(true), 100); // Shorter pause
            return 100;
          }
          return Math.min(100, prev + 20); // 100'ü aşmasın: aşınca mavi dolgu çubuğun dışına taşıyordu
        }
        return prev;
      });
    };

    timer = window.setInterval(updateProgress, 30); // Faster interval
    return () => clearInterval(timer);
  }, [dataLoaded, salaryLoaded]);

  const { getHoliday, allHolidays } = useHolidays(currentDate.getFullYear(), true);
  const updateInfo = useUpdateCheck();
  // uiTheme: 'modern' | 'win11' | 'win95' — tek kaynak (useTheme store).
  // win95Enabled/win11Enabled geriye dönük uyumluluk için türetilmiş
  // boolean'lar; mevcut bileşen yönlendirmeleri bunları kullanmaya devam eder.
  const {
    uiTheme,
    win95Enabled,
    win11Enabled,
    toggleWin95,
    toggleWin11,
    setUiTheme,
  } = useTheme();
  const appIconSrc = getAppIconSrc(uiTheme);
  useAutoBackup();

  React.useEffect(() => {
    googleDriveService.init().catch(console.error);
  }, []);

  // Mesai Bitiş Hatırlatıcısı, hangi günün "çalışma günü" olduğunu haftanın
  // günü + vardiya döngüsüne göre hesaplıyor ama tatilleri/izin günlerini
  // bilmiyor (bkz. reminderExclusions.ts). Burada önümüzdeki ~45 gün için
  // resmi/dini tatilleri VE kullanıcının "izin" olarak işaretlediği günleri
  // toplayıp native tarafa gönderiyoruz; native de alarmı bu tarihlerde
  // atlıyor. Sadece ilgili veriler değiştiğinde (tatiller yüklendiğinde,
  // mesai/izin kaydı eklenip çıkarıldığında) yeniden hesaplanır.
  React.useEffect(() => {
    if (!dataLoaded) return;

    const REMINDER_EXCLUSION_WINDOW_DAYS = 45;
    const today = new Date();
    const windowEnd = new Date(today);
    windowEnd.setDate(windowEnd.getDate() + REMINDER_EXCLUSION_WINDOW_DAYS);
    const todayKey = getDateKey(today);
    const windowEndKey = getDateKey(windowEnd);

    const holidayDates = allHolidays
      .filter(h => h.date >= todayKey && h.date <= windowEndKey)
      .map(h => h.date);

    // Pencere en fazla 2 ay sınırını aşabileceğinden (örn. ayın 20'si + 45
    // gün ≈ 3. ay), 15 günlük aralıklarla örnekleyip olası tüm ayları
    // topluyoruz.
    const monthsToScan = new Set<string>();
    for (let i = 0; i <= REMINDER_EXCLUSION_WINDOW_DAYS; i += 15) {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      monthsToScan.add(`${d.getFullYear()}-${d.getMonth()}`);
    }

    const leaveDates: string[] = [];
    monthsToScan.forEach(key => {
      const [y, m] = key.split('-').map(Number);
      getMonthlyEntries(y, m).forEach(entry => {
        if (entry.type === 'leave' && entry.date >= todayKey && entry.date <= windowEndKey) {
          leaveDates.push(entry.date);
        }
      });
    });

    syncReminderExclusions([...holidayDates, ...leaveDates]);
  }, [dataLoaded, allHolidays, monthlyData, getMonthlyEntries]);

  // Hızlı mesai kısayolu (?action=quick-overtime) ile açıldıysa, modal'ı
  // state'i İLK RENDER'DA (useEffect'i BEKLEMEDEN) doğrudan açık başlat.
  // Önceki haliyle (useEffect içinde setIsModalOpen(true)) uygulama önce
  // NORMAL ana ekranla bir kere render oluyor, SONRA effect çalışıp modal'ı
  // açıyordu — kullanıcı bunu "önce normal açılıyor, sonra mesai ekranı
  // çıkıyor" şeklinde, gözle görülür bir gecikme/flaş olarak fark ediyordu.
  // Senkron başlatma bu ekstra render turunu tamamen ortadan kaldırıyor.
  const [selectedDate, setSelectedDate] = useState<Date | null>(() => (isQuickOvertimeIntent() ? new Date() : null));
  // Win95 temasındaki "farklı ay" paylaşım uyarısı: etiket null değilse modal açık.
  // Handler, kullanıcının kararını bir Promise ile bekler (resolve ref'te tutulur).
  const [monthWarningLabel, setMonthWarningLabel] = useState<string | null>(null);
  const monthWarningResolveRef = React.useRef<((confirmed: boolean) => void) | null>(null);
  const isSharingRef = React.useRef(false); // çift dokunmada ikinci paylaşımı engeller
  const [isModalOpen, setIsModalOpen] = useState(() => isQuickOvertimeIntent());
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAboutModalOpen, setIsAboutModalOpen] = useState(false);
  const [isDataBackupOpen, setIsDataBackupOpen] = useState(false);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [isBilgiOpen, setIsBilgiOpen] = useState(false);

  const updateAvailabilityChanged = useDepsChanged([updateInfo.hasUpdate]);
  if (updateAvailabilityChanged && updateInfo.hasUpdate) {
    setIsUpdateModalOpen(true);
  }

  const handleDateClick = useCallback((date: Date) => {
    setSelectedDate(date);
    setIsModalOpen(true);
  }, []);

  // Yukarıda state senkron olarak zaten açıldı — burada sadece URL'i
  // temizliyoruz ki sayfa yenilenince/geri gidilince tekrar tetiklenmesin.
  React.useEffect(() => {
    if (isQuickOvertimeIntent()) {
      const params = new URLSearchParams(window.location.search);
      params.delete('action');
      const cleanUrl = window.location.pathname + (params.toString() ? `?${params.toString()}` : '') + window.location.hash;
      window.history.replaceState({}, '', cleanUrl);
    }
  }, []);

  // Native "Hızlı Mesai Ekle" widget'ı (bkz. android/.../widget/
  // MesaiWidgetProvider.kt) artık hiçbir Activity/pencere açmıyor — tamamen
  // kendi üzerinde (+/- butonlarıyla) çalışıp kaydı "quick-widget-pending"
  // kuyruğuna yazıyor (bkz. useOvertimeData.ts). Uygulama açıkken eklenen
  // kayıtlar zaten yükleme sırasında işleniyor; bu dinleyici, uygulama ARKA
  // PLANDAYKEN widget kullanılırsa, uygulama öne her geldiğinde kuyruğu
  // kontrol edip varsa güvenle entegre etmek için.
  React.useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    // Tek bir olaya güvenmiyoruz: resume, appStateChange ve görünürlük olayından
    // hangisi gelirse gelsin kuyruk işlenir (eşzamanlı çağrılar birleştirilir).
    const sync = () => { syncPendingWidgetEntries(); };
    const onVisible = () => { if (document.visibilityState === 'visible') sync(); };

    const resumeListener = CapacitorApp.addListener('resume', sync);
    const stateListener = CapacitorApp.addListener('appStateChange', ({ isActive }: { isActive: boolean }) => {
      if (isActive) sync();
    });
    document.addEventListener('visibilitychange', onVisible);

    // Ana ekran ikonundaki "Hızlı Mesai Ekle" kısayolu uygulamanın ÜSTÜNE yarı saydam
    // bir pencere açar: uygulama arka plana gitmez, sadece duraklayıp devam eder. Bu
    // durumda appStateChange ve visibilitychange HİÇ tetiklenmez; resume'a da tek başına
    // güvenmiyoruz. Bu yüzden pencere odağı geri gelince ve uygulama öndeyken kısa
    // aralıkla da kuyruğa bakıyoruz (kuyruk boşsa tek bir hafif okuma, hiçbir şey yapmaz).
    window.addEventListener('focus', sync);
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') sync();
    }, 2000);

    return () => {
      resumeListener.then((l: { remove: () => Promise<void> }) => l.remove());
      stateListener.then((l: { remove: () => Promise<void> }) => l.remove());
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', sync);
      window.clearInterval(poll);
    };
  }, []);

  // Native "Hızlı Mesai Ekle" App Shortcut (bkz. android/.../res/xml/shortcuts.xml)
  // — ana ekran ikonuna basılı tutunca çıkan kısayol — uygulamayı özel URL
  // şemasıyla (com.efek0349.mesaitakip://quick-overtime) açıyor. PWA
  // tarafındaki ?action=quick-overtime query-param mantığı native APK'da
  // işlemediği için (URL yeniden yüklenmiyor, WebView zaten açık), bunu
  // Capacitor'ın "appUrlOpen" event'iyle ayrıca yakalayıp aynı modalı
  // açıyoruz — hem uygulama kapalıyken kısayoldan açılırsa, hem de
  // uygulama zaten arka planda/önde açıkken kısayola tekrar dokunulursa.
  React.useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const listenerPromise = CapacitorApp.addListener('appUrlOpen', (data) => {
      if (data.url?.includes('quick-overtime')) {
        setSelectedDate(new Date());
        setIsModalOpen(true);
      }
    });

    return () => {
      listenerPromise.then((listener) => listener.remove());
    };
  }, []);

  const handleCloseModal = useCallback(() => {
    setIsModalOpen(false);
    setSelectedDate(null);
  }, []);

  const handleOpenSettings = useCallback(() => {
    setIsSettingsOpen(true);
  }, []);

  const handleOpenDataBackup = useCallback(() => {
    setIsDataBackupOpen(true);
  }, []);

  const handleCloseSettings = useCallback(() => setIsSettingsOpen(false), []);
  const handleCloseAbout = useCallback(() => setIsAboutModalOpen(false), []);
  const handleCloseDataBackup = useCallback(() => setIsDataBackupOpen(false), []);
  const handleCloseUpdate = useCallback(() => setIsUpdateModalOpen(false), []);
  const handleCloseBilgi = useCallback(() => setIsBilgiOpen(false), []);

  const handleOpenLink = useCallback(async (url: string) => {
    try {
      await Browser.open({ url });
    } catch (error) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }, []);

  const handleShareMonthlyStats = useCallback(async () => {
    if (isSharingRef.current) return; // uyarı veya paylaşım zaten sürüyor
    isSharingRef.current = true;
    try {
      const year = currentDate.getFullYear();
      const month = currentDate.getMonth();
      const today = new Date();
      if (year !== today.getFullYear() || month !== today.getMonth()) {
        const monthLabel = `${TURKISH_MONTHS[month]} ${year}`;
        let confirmed: boolean;
        if (win95Enabled) {
          confirmed = await new Promise<boolean>((resolve) => {
            monthWarningResolveRef.current = resolve;
            setMonthWarningLabel(monthLabel);
          });
        } else {
          const { value } = await Dialog.confirm({
            title: 'Farklı Ay',
            message: `Bu ay değil, ${monthLabel} verisini paylaşıyorsunuz.`,
            okButtonTitle: 'Yine de Paylaş',
            cancelButtonTitle: 'Vazgeç'
          });
          confirmed = value;
        }
        if (!confirmed) return;
      }
      const monthSalary = getSalaryForDate(currentDate);
      const effectiveSettings = {
        ...settings,
        monthlyGrossSalary: monthSalary.monthlyGrossSalary,
        bonus: monthSalary.bonus,
        isSaturdayWork: monthSalary.isSaturdayWork ?? settings.isSaturdayWork,
        shiftSystemEnabled: monthSalary.shiftSystemEnabled ?? settings.shiftSystemEnabled,
        shiftSystemType: monthSalary.shiftSystemType ?? settings.shiftSystemType
      };
      const exportText = await generateShareableSummaryText(year, month, monthlyData, effectiveSettings, getHoliday);
      const title = `${TURKISH_MONTHS[month]} ${year} Mesai Özeti`;
      await shareText(exportText, title);
    } catch (error) {
      console.error('Aylık rapor paylaşılamadı:', error);
      showToast('Rapor paylaşılırken bir hata oluştu.', 'error');
    } finally {
      isSharingRef.current = false;
    }
  }, [currentDate, monthlyData, settings, getHoliday, getSalaryForDate, win95Enabled]);

  const resolveMonthWarning = useCallback((confirmed: boolean) => {
    const resolve = monthWarningResolveRef.current;
    monthWarningResolveRef.current = null;
    setMonthWarningLabel(null);
    resolve?.(confirmed);
  }, []);

  // Uyarı açıkken ay değişirse (Win95 pencereleri bloklamaz) veya tema değişirse
  // bekleyen isteği "vazgeç" say: eski ay için paylaşım sürmesin, kilit kalmasın.
  // Etiket state'i render sırasında temizlenir; bekleyen Promise ise effect'te
  // (yalnızca ref üzerinden, setState çağırmadan) "vazgeç" olarak çözülür.
  const monthWarningContextChanged = useDepsChanged([currentDate, win95Enabled]);
  if (monthWarningContextChanged && monthWarningLabel !== null) {
    setMonthWarningLabel(null);
  }
  React.useEffect(() => {
    const resolve = monthWarningResolveRef.current;
    monthWarningResolveRef.current = null;
    resolve?.(false);
  }, [currentDate, win95Enabled]);

  const handleClearMonthlyStats = useCallback(async () => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const { value } = await Dialog.confirm({
      title: 'Ayı Temizle',
      message: `${TURKISH_MONTHS[month]} ${year} ayındaki tüm mesai kayıtlarını silmek istediğinizden emin misiniz?`,
      okButtonTitle: 'Sil',
      cancelButtonTitle: 'Vazgeç'
    });
    if (value) {
      clearMonthData(year, month);
    }
  }, [currentDate, clearMonthData]);

  const handleDateChange = useCallback((date: Date) => {
    setCurrentDate(date);
  }, []);

  const hasData = useMemo(
    () => hasMonthData(currentDate.getFullYear(), currentDate.getMonth()),
    [currentDate, hasMonthData, monthlyData]
  );

  // ─── Splash / Yükleniyor ekranı ───────────────────────────────────────────
  // win95Enabled durumuna göre iki ayrı görünüm: Win95 (splash: Frame+ProgressBar, merkeze hizalı logo/isim)
  // veya orijinal Tailwind tasarımı (rounded ikon kutusu, gradient ilerleme çubuğu).
  if (!isFullyReady) {
    if (win95Enabled) {
      return (
        <div className="win95-desktop fixed inset-0 flex items-center justify-center z-[9999]">
          <Frame
            className="win95-window-enter"
            boxShadow="out"
            style={{ width: 260, padding: '28px 24px' }}
          >
            <div className="flex flex-col items-center" style={{ gap: 16 }}>
              <img
                src={appIconSrc}
                alt="App Icon"
                style={{ width: 64, height: 64, objectFit: 'cover', imageRendering: 'pixelated' }}
              />
              <span style={{ fontSize: 15, fontWeight: 700, textAlign: 'center', lineHeight: 1.2 }}>
                Mesai Takip
              </span>
              <div style={{ width: '100%' }}>
                {/* ÖNEMLİ: ProgressBar'ın varsayılan genişliği 150px SABİT
                    (React95'in kendi kaynak kodundan doğrulandı) — kapsayıcı
                    div'in width:100% vermesi yetmiyor, ProgressBar'a width
                    prop'u AYRICA verilmeli. Bu eksikti, bar her zaman 150px
                    kalıp 260px'lik pencerenin solunda duruyordu. */}
                <ProgressBar percent={Math.min(100, Math.max(0, Math.round(visualProgress)))} width="100%" />
              </div>
              <span style={{ fontSize: 11, textAlign: 'center' }}>
                {visualProgress >= 100 ? 'Hazır!' : 'Veriler Yükleniyor...'}
              </span>
            </div>
          </Frame>
        </div>
      );
    }

    if (win11Enabled) {
      return (
        <div className="win11-desktop win11-splash" role="status" aria-live="polite">
          <div className="win11-splash-card">
            <img
              src={appIconSrc}
              alt="Mesai Takip"
              className="win11-splash-icon"
              draggable={false}
            />
            <span className="win11-splash-title">Mesai Takip</span>
            <div className="win11-splash-progress">
              <span style={{ width: `${Math.min(100, Math.max(0, visualProgress))}%` }} />
            </div>
            <span className="win11-splash-text">
              {visualProgress >= 100 ? 'Hazır!' : 'Veriler Yükleniyor...'}
            </span>
          </div>
        </div>
      );
    }

    return (
      <div className="fixed inset-0 bg-gray-100 dark:bg-black flex items-center justify-center z-[9999]">
        <div className="flex flex-col items-center gap-6 animate-in fade-in duration-700">
          <div className="relative">
            <div className="absolute inset-0 bg-blue-500 blur-2xl opacity-20 animate-pulse" />
            <div className="relative w-24 h-24 rounded-[28px] overflow-hidden shadow-2xl border-b-4 border-gray-200 dark:border-gray-800 bg-white p-1">
              <img
                src={appIconSrc}
                alt="App Icon"
                className="w-full h-full object-cover rounded-2xl"
              />
            </div>
          </div>
          <div className="flex flex-col items-center gap-4 w-48">
            <h2 className="text-2xl font-black text-gray-800 dark:text-white tracking-tighter uppercase">
              Mesai Takip
            </h2>
            <div className="w-full h-1.5 bg-gray-200 dark:bg-gray-800 rounded-full overflow-hidden shadow-inner border border-gray-300/20 dark:border-white/5">
              <div
                className="h-full bg-gradient-to-r from-blue-400 via-blue-600 to-blue-400 rounded-full transition-all duration-300 ease-out"
                style={{ width: `${Math.min(100, Math.max(0, visualProgress))}%` }}
              />
            </div>
            <p className="text-[0.625rem] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest animate-pulse">
              {visualProgress >= 100 ? 'Hazır!' : 'Veriler Yükleniyor'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ─── Ortak modaller (her iki temada da aynı, Suspense+Toast paylaşılır) ───
  const sharedModals = (
    <>
      <Suspense fallback={null}>
        {isModalOpen && (
          <OvertimeModal isOpen={isModalOpen} onClose={handleCloseModal} selectedDate={selectedDate} win95Enabled={win95Enabled} />
        )}
        {isSettingsOpen && (
          <Settings isOpen={isSettingsOpen} onClose={handleCloseSettings} currentDate={currentDate} win95Enabled={win95Enabled} />
        )}
        {isAboutModalOpen && (
          <AboutModal isOpen={isAboutModalOpen} onClose={handleCloseAbout} win95Enabled={win95Enabled} />
        )}
        {isDataBackupOpen && (
          <DataBackupModal isOpen={isDataBackupOpen} onClose={handleCloseDataBackup} currentDate={currentDate} win95Enabled={win95Enabled} />
        )}
        {isUpdateModalOpen && (
          <UpdateModal
            isOpen={isUpdateModalOpen}
            onClose={handleCloseUpdate}
            version={updateInfo.latestVersion}
            onDownload={() => handleOpenLink('https://github.com/efek0349/mesaitakip/releases')}
            win95Enabled={win95Enabled}
          />
        )}
        {isBilgiOpen && (
          <BilgiModal isOpen={isBilgiOpen} onClose={handleCloseBilgi} win95Enabled={win95Enabled} />
        )}
      </Suspense>
      {win95Enabled && monthWarningLabel !== null && (
        <MonthWarningModalWin95
          isOpen={true}
          monthLabel={monthWarningLabel}
          onConfirm={() => resolveMonthWarning(true)}
          onCancel={() => resolveMonthWarning(false)}
        />
      )}
      {emptyDataNotice.open && (
        win95Enabled
          ? <EmptyDataNoticeWin95 onConfirm={emptyDataNotice.dismiss} />
          : <EmptyDataNoticeTailwind onConfirm={emptyDataNotice.dismiss} />
      )}
      <Toast win95Enabled={win95Enabled} />
    </>
  );

  // ─── WIN95 GÖRÜNÜMÜ ────────────────────────────────────────────────────────
  if (win95Enabled) {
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
                    onDateChange={handleDateChange}
                    onDateClick={handleDateClick}
                    win95Enabled={true}
                  />
                </div>
              </div>
              {/* Ay Özetleri: TEK kayan alan — kıdem/mesai/izin detayları
                  açıldığında sadece burası uzar ve kayar, Takvim etkilenmez. */}
              <div className="flex-1 min-h-0 landscape:basis-1/2 overflow-y-auto">
                <MonthlyStats
                  currentDate={currentDate}
                  onOpenSettings={handleOpenSettings}
                  onOpenDataBackup={handleOpenDataBackup}
                  win95Enabled={true}
                />
              </div>
            </div>
          </Frame>
        </div>

        {sharedModals}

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
            onOpenDataBackup={handleOpenDataBackup}
            onOpenSettings={handleOpenSettings}
            onShareMonthlyStats={handleShareMonthlyStats}
            onClearMonthlyStats={handleClearMonthlyStats}
            onOpenBilgi={() => setIsBilgiOpen(true)}
            onOpenAbout={() => setIsAboutModalOpen(true)}
            canShare={hasData}
            canClear={hasData}
            uiTheme={uiTheme}
            onSetUiTheme={setUiTheme}
          />
        </div>
      </div>
    );
  }

  // ─── WINDOWS 11 (FLUENT) GÖRÜNÜMÜ ──────────────────────────────────────────
  if (win11Enabled) {
    const displayName = `${settings.firstName} ${settings.lastName}`.trim() || 'Mesai Takip';

    return (
      <div className="win11-desktop h-screen-dynamic">
        <div className="win11-window-wrap">
          <div className="win11-window">
            {/* Fluent başlık çubuğu — gerçek eylemler Ayarlar düğmesinde ve
                görev çubuğunda. Süsleme amaçlı pencere düğmeleri kaldırıldı. */}
            <header className="win11-titlebar">
              <img
                src={getAppIconSrc('win11')}
                alt=""
                className="win11-titlebar-icon"
                draggable={false}
              />
              <span className="win11-titlebar-title">
                {displayName === 'Mesai Takip' ? 'Mesai Takip' : `Mesai Takip — ${displayName}`}
              </span>
              <span className="win11-titlebar-spacer" />
              <button
                type="button"
                className="win11-titlebar-button"
                onClick={handleOpenSettings}
                aria-label="Ayarlar"
                title="Ayarlar"
              >
                <SettingsIcon aria-hidden="true" />
              </button>
            </header>

            <div className="win11-window-body">
              <div
                ref={setCalendarFitBounds}
                className="win11-window-content flex-col landscape:flex-row"
              >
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
                      onDateChange={handleDateChange}
                      onDateClick={handleDateClick}
                      win95Enabled={false}
                    />
                  </div>
                </div>

                <div className="flex-1 min-h-0 landscape:basis-1/2 overflow-y-auto">
                  <MonthlyStats
                    currentDate={currentDate}
                    onOpenSettings={handleOpenSettings}
                    onOpenDataBackup={handleOpenDataBackup}
                    win95Enabled={false}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {sharedModals}

        <Win11Shell
          onOpenDataBackup={handleOpenDataBackup}
          onOpenSettings={handleOpenSettings}
          onShareMonthlyStats={handleShareMonthlyStats}
          onClearMonthlyStats={handleClearMonthlyStats}
          onOpenBilgi={() => setIsBilgiOpen(true)}
          onOpenAbout={() => setIsAboutModalOpen(true)}
          canShare={hasData}
          canClear={hasData}
          uiTheme={uiTheme}
          onSetUiTheme={setUiTheme}
          userLabel={displayName}
        />
      </div>
    );
  }

  // ─── ORİJİNAL (TAILWIND) GÖRÜNÜMÜ ─────────────────────────────────────────
  return (
    <div className="bg-gray-100 dark:bg-black h-screen-dynamic flex flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">

      {/* Header */}
      <div className="flex-shrink-0">
        <div className="container mx-auto px-2 pt-4 max-w-4xl">
          <div className="flex items-center justify-between gap-2">

            {/* SOL TARAF: Uygulama İkonu + İsim/Soyisim */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsAboutModalOpen(true)}
                className="flex items-center justify-center w-10 h-10 rounded-lg overflow-hidden shadow-md border-b-4 border-gray-300 dark:border-gray-700 active:border-b-0 active:translate-y-1 transition-all flex-shrink-0 bg-white"
                aria-label="Hakkında"
              >
                <img
                  src={appIconSrc}
                  alt="App Icon"
                  className="w-full h-full object-cover"
                />
              </button>

              {(settings.firstName || settings.lastName) && (
                <div className="hidden min-[360px]:flex flex-col justify-center min-w-0 pr-1">
                  <span className="text-[0.5625rem] font-bold text-gray-800 dark:text-gray-200 leading-tight truncate">
                    {settings.firstName}
                  </span>
                  <span className="text-[0.5625rem] font-bold text-gray-800 dark:text-gray-200 leading-tight truncate">
                    {settings.lastName}
                  </span>
                </div>
              )}
            </div>

            {/* Action Icons (sağ) */}
            <ActionIcons
              onOpenDataBackup={handleOpenDataBackup}
              onOpenSettings={handleOpenSettings}
              onShareMonthlyStats={handleShareMonthlyStats}
              onClearMonthlyStats={handleClearMonthlyStats}
              onOpenBilgi={() => setIsBilgiOpen(true)}
              onToggleWin95={toggleWin95}
              onToggleWin11={toggleWin11}
              canShare={hasData}
              canClear={hasData}
              className="flex-shrink-0"
            />
          </div>
        </div>
      </div>

      {/* İçerik Alanı — ÖNEMLİ: Bu dış div artık KENDİSİ scroll OLMUYOR
          (eskiden overflow-y-auto idi). Böylece Takvim, sayfanın kayan
          alanının DIŞINDA kalıyor ve gerçek anlamda "sabit" oluyor —
          "sticky" pozisyonlamaya bağımlı olmadığı için tarayıcı/zoom
          kaynaklı kayma sorunlarından etkilenmiyor. Kayan TEK alan artık
          sadece Ay Özetleri sütunu (flex-1 + overflow-y-auto). */}
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
        <div
          ref={setCalendarFitBounds}
          className="container mx-auto px-2 max-w-4xl landscape:max-w-6xl flex-1 min-h-0 flex flex-col landscape:flex-row gap-4"
        >
          {/* Takvim: SABİT — kaymaz, scrollbar açmaz. Kapladığı GERÇEK
              alana (yukarıdaki `calendarFitBounds` ile JS ile ölçülüyor:
              portrait'te bu alanın %56'sı, landscape'te sütunun tam
              yüksekliği) sığmıyorsa `useAutoFitScale` ile görsel olarak
              KÜÇÜLTÜLÜR (asla büyütülmez, asla scroll etmez). */}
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
                onDateChange={handleDateChange}
                onDateClick={handleDateClick}
                win95Enabled={false}
              />
            </div>
          </div>
          {/* Ay Özetleri: TEK kayan alan — kıdem/mesai/izin detayları
              açıldığında sadece burası uzar ve kayar, Takvim etkilenmez. */}
          <div className="flex-1 min-h-0 landscape:basis-1/2 overflow-y-auto">
            <MonthlyStats
              currentDate={currentDate}
              onOpenSettings={handleOpenSettings}
              onOpenDataBackup={handleOpenDataBackup}
              win95Enabled={false}
            />
          </div>
        </div>
      </div>

      {sharedModals}
    </div>
  );
}

export default App;
