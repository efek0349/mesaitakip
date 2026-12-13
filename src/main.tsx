import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';
// React95 (Win95 teması) stilleri — sıra önemli DEĞİL, çünkü:
// React95 `GlobalStyle` + `win95.css` artık BURADA DEĞİL; yalnızca Win95
// arayüzü etkinleşince yüklenir (bkz. components/win95/win95Styles.ts ve
// loadWin95Bundle.ts). Böylece Windows 11 / Klasik kullananlar bu CSS'i hiç
// indirmez. Bizim win95-overrides.css'imiz KÜÇÜK olduğu ve tema geçişini
// anında yönetmesi gerektiği için ana pakette kalır; kuralları katmansız
// (unlayered) olduğundan React95'in `@layer react95*` kurallarından her zaman
// üstündür — yükleme sırasına bağımlılık yoktur.
import './win95-overrides.css';
// Windows 11 (Fluent) katmanı — yalnızca <html class="win11-mode"> iken etkili.
// win95-overrides.css'ten SONRA gelir; böylece iki tema aynı anda sınıf
// taşısa bile (geçiş anında) Win11 kuralları en son sözü söyler.
import './win11-overrides.css';
import { initializeViewportHandler } from './utils/androidUtils';
import { loadWin95Bundle } from './loadWin95Bundle';
import { initAnalyticsConsent } from './utils/analyticsConsent';

// Açılışta tema Win95 kayıtlıysa React95 JS+CSS paketini React mount olmadan
// HEMEN indirmeye başla — böylece Win95 arayüzü görünürken stiller de hazır olur.
if (typeof document !== 'undefined' && document.documentElement.classList.contains('win95-mode')) {
  void loadWin95Bundle();
}

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element (#root) bulunamadı. index.html dosyasını kontrol edin.');
}

// Initialize the viewport handler to manage safe areas and capture the cleanup function
const cleanupViewport = initializeViewportHandler();

// Handle Hot Module Replacement (HMR) cleanup in development
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    cleanupViewport();
  });
}

// Service worker'ı SADECE web'de kaydet.
//  - Capacitor (native Android) WebView'inde anlamsız; window.Capacitor global'i
//    native ortamda otomatik enjekte edilir (en hafif tespit).
//  - Tauri'de ise ZARARLI: uygulama `http://tauri.localhost` özel protokolünden
//    sunulur ve sw.js'in fetch handler'ı üst düzey gezinmeyi yeniden fetch
//    etmeye çalışıp başarısız olur → pencere "tauri.localhost erişilemiyor"
//    hatasıyla açılır. Bu yüzden Tauri'de SW ne kaydedilir ne de (daha önce
//    kaydolmuşsa) bırakılır; mevcut kayıtlar temizlenir.
const isCapacitorNative = !!(window as { Capacitor?: { isNativePlatform?: () => boolean } })
  .Capacitor?.isNativePlatform?.();
// Tauri v2, IPC için her zaman window.__TAURI_INTERNALS__ enjekte eder.
const isTauri = '__TAURI_INTERNALS__' in window || '__TAURI__' in window;

if ('serviceWorker' in navigator && !isCapacitorNative) {
  if (isTauri) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => { /* yoksay */ });
  } else {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('Service worker kaydı başarısız:', err);
      });
    });
  }
}

// Kullanım istatistikleri: kayıtlı onay varsa yükle, yoksa Google'a hiç istek gitmez.
void initAnalyticsConsent();

createRoot(rootElement).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
