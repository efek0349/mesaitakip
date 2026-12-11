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

// Service worker'ı SADECE web'de kaydet — native (Capacitor) uygulamada
// gereksiz/anlamsız, WebView zaten kendi native shell'i üzerinden çalışıyor.
// window.Capacitor global'i, native ortamda Capacitor tarafından otomatik
// enjekte edilir; import gerektirmeyen en hafif tespit yöntemi bu.
if ('serviceWorker' in navigator && !(window as any).Capacitor?.isNativePlatform?.()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('Service worker kaydı başarısız:', err);
    });
  });
}

createRoot(rootElement).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
