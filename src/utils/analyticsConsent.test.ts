import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.mock('./storageUtils', () => ({
  storage: {
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    set: vi.fn(async (key: string, value: string) => { store.set(key, value); }),
    remove: vi.fn(async (key: string) => { store.delete(key); }),
  },
}));

const platform = { native: false };
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => platform.native },
  registerPlugin: () => ({}),
}));

const nativeSetEnabled = vi.fn();
vi.mock('./nativeAnalytics', () => ({
  NativeAnalytics: { setEnabled: (opts: { enabled: boolean }) => nativeSetEnabled(opts) },
}));

import {
  ANALYTICS_CONSENT_KEY,
  GA_MEASUREMENT_ID,
  __resetAnalyticsConsentForTests,
  getAnalyticsConsentSnapshot,
  initAnalyticsConsent,
  setAnalyticsConsent,
} from './analyticsConsent';

let appended: { src: string }[];
let cookieJar: string;

beforeEach(() => {
  platform.native = false;
  nativeSetEnabled.mockReset();
  nativeSetEnabled.mockImplementation(async ({ enabled }: { enabled: boolean }) => ({ available: true, enabled }));
  store.clear();
  appended = [];
  cookieJar = '_ga=GA1.1.123; _ga_ABC=GS1.1.9; tema=koyu';
  __resetAnalyticsConsentForTests();
  vi.stubGlobal('window', {});
  vi.stubGlobal('location', { hostname: 'ornek.test' });
  vi.stubGlobal('document', {
    createElement: () => ({ src: '', async: false }),
    head: { appendChild: (el: { src: string }) => appended.push(el) },
    get cookie() { return cookieJar; },
    set cookie(value: string) {
      // "ad=; expires=1970..." → ilgili çerezi sil
      const name = value.split('=')[0];
      if (value.includes('1970')) {
        cookieJar = cookieJar.split(';').map((p) => p.trim()).filter((p) => p.split('=')[0] !== name).join('; ');
      }
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('analyticsConsent', () => {
  it('kayıtlı tercih yokken HİÇBİR betik yüklenmez (varsayılan kapalı)', async () => {
    await initAnalyticsConsent();
    expect(appended).toHaveLength(0);
    expect(getAnalyticsConsentSnapshot()).toMatchObject({ granted: false, ready: true });
  });

  it('reddedilmiş tercihle açılışta betik yüklenmez', async () => {
    store.set(ANALYTICS_CONSENT_KEY, 'denied');
    await initAnalyticsConsent();
    expect(appended).toHaveLength(0);
  });

  it('onaylı tercihle açılışta Google betikleri yüklenir', async () => {
    store.set(ANALYTICS_CONSENT_KEY, 'granted');
    await initAnalyticsConsent();
    expect(appended.map((el) => el.src)).toEqual([
      expect.stringContaining('googletagmanager.com/gtm.js'),
      expect.stringContaining(`googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`),
    ]);
    expect(getAnalyticsConsentSnapshot().granted).toBe(true);
  });

  it('onay verilince yüklenir ve tercih kaydedilir; ikinci çağrı betikleri tekrar eklemez', async () => {
    await setAnalyticsConsent(true);
    await setAnalyticsConsent(true);
    expect(appended).toHaveLength(2);
    expect(store.get(ANALYTICS_CONSENT_KEY)).toBe('granted');
  });

  it('onay geri alınınca ölçüm bayrağı kapanır, çerezler silinir, yeniden başlatma önerilir', async () => {
    await setAnalyticsConsent(true);
    await setAnalyticsConsent(false);
    const w = window as unknown as Record<string, unknown>;
    expect(w[`ga-disable-${GA_MEASUREMENT_ID}`]).toBe(true);
    expect(cookieJar).toBe('tema=koyu'); // yalnızca analitik çerezleri silindi
    expect(getAnalyticsConsentSnapshot()).toMatchObject({ granted: false, needsRestart: true });
    expect(store.get(ANALYTICS_CONSENT_KEY)).toBe('denied');
  });

  it('hiç yüklenmemişken reddetmek yeniden başlatma önerisi üretmez', async () => {
    await setAnalyticsConsent(false);
    expect(getAnalyticsConsentSnapshot().needsRestart).toBe(false);
  });

  it('onay yeniden verilince ölçüm bayrağı tekrar açılır', async () => {
    await setAnalyticsConsent(true);
    await setAnalyticsConsent(false);
    await setAnalyticsConsent(true);
    const w = window as unknown as Record<string, unknown>;
    expect(w[`ga-disable-${GA_MEASUREMENT_ID}`]).toBe(false);
    expect(appended).toHaveLength(2); // betikler yeniden eklenmedi
  });

  describe('Android (native)', () => {
    beforeEach(() => {
      platform.native = true;
    });

    it('kayıtlı onay varsa native SDK açılır, web betikleri YÜKLENMEZ', async () => {
      store.set(ANALYTICS_CONSENT_KEY, 'granted');
      await initAnalyticsConsent();
      expect(nativeSetEnabled).toHaveBeenCalledWith({ enabled: true });
      expect(appended).toHaveLength(0);
      expect(getAnalyticsConsentSnapshot()).toMatchObject({ available: true, granted: true, ready: true });
    });

    it('onay yokken her açılışta native toplama KAPALI olarak uygulanır', async () => {
      await initAnalyticsConsent();
      expect(nativeSetEnabled).toHaveBeenCalledWith({ enabled: false });
      expect(appended).toHaveLength(0);
      expect(getAnalyticsConsentSnapshot()).toMatchObject({ available: true, granted: false });
    });

    it('onay verilip geri alınınca native SDK açılır/kapanır ve tercih kaydedilir', async () => {
      await setAnalyticsConsent(true);
      expect(nativeSetEnabled).toHaveBeenLastCalledWith({ enabled: true });
      expect(store.get(ANALYTICS_CONSENT_KEY)).toBe('granted');
      await setAnalyticsConsent(false);
      expect(nativeSetEnabled).toHaveBeenLastCalledWith({ enabled: false });
      expect(store.get(ANALYTICS_CONSENT_KEY)).toBe('denied');
      expect(getAnalyticsConsentSnapshot()).toMatchObject({ granted: false, needsRestart: false });
      expect(appended).toHaveLength(0);
    });

    it('eklenti yoksa/hata verirse analitik "yok" sayılır, anahtar gizlenir ve onay SAKLANMAZ', async () => {
      nativeSetEnabled.mockRejectedValue(new Error('plugin not implemented'));
      store.set(ANALYTICS_CONSENT_KEY, 'granted');
      await initAnalyticsConsent();
      expect(getAnalyticsConsentSnapshot()).toMatchObject({ available: false, granted: false });
      await setAnalyticsConsent(true);
      expect(getAnalyticsConsentSnapshot()).toMatchObject({ available: false, granted: false });
      expect(store.get(ANALYTICS_CONSENT_KEY)).toBe('granted'); // set() hiç kaydetmedi (eski değer)
    });

    it('google-services.json eksikse eklenti available=false döner → anahtar gizlenir', async () => {
      nativeSetEnabled.mockResolvedValue({ available: false, enabled: false });
      await initAnalyticsConsent();
      expect(getAnalyticsConsentSnapshot().available).toBe(false);
    });
  });

  it('web sürümünde native SDK hiç çağrılmaz', async () => {
    store.set(ANALYTICS_CONSENT_KEY, 'granted');
    await initAnalyticsConsent();
    await setAnalyticsConsent(false);
    expect(nativeSetEnabled).not.toHaveBeenCalled();
  });

  it('web sürümünde analitik mümkündür', async () => {
    await initAnalyticsConsent();
    expect(getAnalyticsConsentSnapshot().available).toBe(true);
  });
});
