import { Capacitor } from '@capacitor/core';
import { storage } from './storageUtils';
import { NativeAnalytics } from './nativeAnalytics';

/**
 * analyticsConsent — kullanım istatistikleri (Google Analytics / Tag Manager) için
 * KULLANICI ONAYI ve onaya bağlı yükleme.
 *
 * İlke: varsayılan KAPALI (opt-in). Kullanıcı Ayarlar → Sistem'de açmadıkça Google'a
 * hiçbir istek gitmez; betikler index.html'de DEĞİL, yalnızca onay verilince dinamik
 * olarak eklenir. Onay geri alınırsa ölçüm bayrağı kapatılır ve analitik çerezleri silinir.
 *
 * İki çalışma biçimi vardır:
 *  - Web / masaüstü: Google Analytics + Tag Manager betikleri onay verilince dinamik eklenir.
 *  - Android (Capacitor): web betikleri ASLA yüklenmez (çifte sayım olmasın); onay,
 *    native Firebase Analytics SDK'sına AnalyticsPlugin.kt üzerinden iletilir. SDK manifestte
 *    varsayılan kapalıdır ve her açılışta kayıtlı onay yeniden uygulanır.
 *
 * Not: Yüklenmiş bir betik sayfadan "çıkarılamaz". Bu yüzden onay, aynı oturumda
 * geri alınırsa ölçüm durdurulur ama tam temizlik için uygulamanın yeniden başlatılması
 * önerilir (`needsRestart`).
 */

export const ANALYTICS_CONSENT_KEY = 'mesai-analytics-consent';
export const GA_MEASUREMENT_ID = 'G-FDDVWMXF4F';
export const GTM_CONTAINER_ID = 'GTM-WHK8KLQS';

/** Android (Capacitor) uygulamasında mıyız? Orada onay native SDK'ya iletilir. */
const isNative = (): boolean => Capacitor.isNativePlatform();

/**
 * Native toplamayı açar/kapatır. false dönerse bu derlemede analitik yoktur
 * (eklenti yok, google-services.json eksik vb.).
 */
async function applyNativeCollection(enabled: boolean): Promise<boolean> {
  try {
    const result = await NativeAnalytics.setEnabled({ enabled });
    return result.available !== false;
  } catch {
    return false;
  }
}

export interface AnalyticsConsentState {
  /** Bu derlemede analitik/onay anahtarı var mı? (Android'de eklenti veya google-services.json yoksa false) */
  available: boolean;
  /** Kullanıcı onay verdi mi? (kayıt okunana kadar false) */
  granted: boolean;
  /** Kayıtlı tercih okundu mu? */
  ready: boolean;
  /** Bu oturumda analitik yüklenmişti ve onay geri alındı: tam temizlik için yeniden başlatma önerilir. */
  needsRestart: boolean;
}

let state: AnalyticsConsentState = { available: true, granted: false, ready: false, needsRestart: false };
let loaded = false;
const listeners = new Set<() => void>();

const setState = (next: Partial<AnalyticsConsentState>) => {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
};

export const subscribeAnalyticsConsent = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getAnalyticsConsentSnapshot = (): AnalyticsConsentState => state;

type AnalyticsWindow = Window & Record<string, unknown> & { dataLayer?: unknown[] };

/** Betikleri ekler (yalnızca bir kez). Yalnızca onay verilmişse çağrılır. */
function loadAnalytics() {
  const w = window as unknown as AnalyticsWindow;
  // Önceki oturumda/bu oturumda kapatılmış olabilir: ölçümü yeniden aç
  w[`ga-disable-${GA_MEASUREMENT_ID}`] = false;
  if (loaded) return;
  loaded = true;

  w.dataLayer = w.dataLayer || [];
  // gtag, standart tanımıyla `arguments` nesnesini dataLayer'a iter
  const gtag = function gtag(..._args: unknown[]) {
    w.dataLayer!.push(arguments);
  };
  w.gtag = gtag;
  gtag('js', new Date());
  gtag('config', GA_MEASUREMENT_ID);

  // Google Tag Manager
  w.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
  const addScript = (src: string) => {
    const script = document.createElement('script');
    script.async = true;
    script.src = src;
    document.head.appendChild(script);
  };
  addScript(`https://www.googletagmanager.com/gtm.js?id=${GTM_CONTAINER_ID}`);
  addScript(`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`);
}

/** Ölçümü durdurur ve analitik çerezlerini siler. */
function disableAnalytics() {
  const w = window as unknown as AnalyticsWindow;
  w[`ga-disable-${GA_MEASUREMENT_ID}`] = true;
  try {
    const hosts = [location.hostname, `.${location.hostname}`, ''];
    document.cookie
      .split(';')
      .map((part) => part.split('=')[0].trim())
      .filter((name) => name === '_ga' || name.startsWith('_ga_') || name === '_gid' || name.startsWith('_gat'))
      .forEach((name) => {
        hosts.forEach((host) => {
          document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${host ? `; domain=${host}` : ''}`;
        });
      });
  } catch {
    /* çerez erişimi yoksa (native WebView vb.) yok say */
  }
}

/** Açılışta bir kez çağrılır: kayıtlı tercihi okur, onay varsa analitiği yükler. */
export async function initAnalyticsConsent(): Promise<void> {
  let granted = false;
  try {
    granted = (await storage.get(ANALYTICS_CONSENT_KEY)) === 'granted';
  } catch {
    /* okunamıyorsa güvenli taraf: onay yok (granted false kalır) */
  }

  if (isNative()) {
    // Her açılışta kayıtlı tercihi native SDK'ya uygula (onay yoksa KAPALI kalmasını garanti eder).
    const available = await applyNativeCollection(granted);
    setState({ available, granted: available && granted, ready: true, needsRestart: false });
    return;
  }

  if (granted) loadAnalytics();
  setState({ available: true, granted, ready: true });
}

/** Kullanıcı tercihini kaydeder ve hemen uygular. */
export async function setAnalyticsConsent(granted: boolean): Promise<void> {
  if (isNative()) {
    const available = await applyNativeCollection(granted);
    if (!available) {
      setState({ available: false, granted: false, ready: true, needsRestart: false });
      return;
    }
    setState({ available: true, granted, ready: true, needsRestart: false });
  } else if (granted) {
    loadAnalytics();
    setState({ granted: true, ready: true, needsRestart: false });
  } else {
    disableAnalytics();
    setState({ granted: false, ready: true, needsRestart: loaded });
  }
  try {
    await storage.set(ANALYTICS_CONSENT_KEY, granted ? 'granted' : 'denied');
  } catch (error) {
    console.error('Analitik tercihi kaydedilemedi:', error);
  }
}

/** Yalnızca testler için: modül durumunu sıfırlar. */
export function __resetAnalyticsConsentForTests() {
  state = { available: true, granted: false, ready: false, needsRestart: false };
  loaded = false;
  listeners.clear();
}
