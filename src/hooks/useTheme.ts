import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { storage } from '../utils/storageUtils';
import { WidgetUpdate } from '../utils/widgetUpdate';
import { syncAppIcon } from '../utils/appIcon';
import { loadWin95Bundle } from '../loadWin95Bundle';
import {
  getNextUiTheme,
  type FontScale,
  type Theme,
  type UiTheme,
  type Win95Font,
} from '../types/theme';

export type { FontScale, Theme, UiTheme, Win95Font } from '../types/theme';

/**
 * Tema durumu artık modül seviyesinde TEK bir store'da tutuluyor.
 *
 * Neden: useTheme() App, Ayarlar, Win95Shell gibi birden fazla bileşende
 * çağrılıyor. Önceden her çağrı kendi useState kopyasını oluşturuyordu;
 * Ayarlar'dan Win11/Win95 seçildiğinde App'in yeniden render olması için
 * ayrı bir mekanizma gerekiyordu. useSyncExternalStore ile tüm kopyalar
 * aynı kaynağı dinliyor: tema değişince App dahil herkes aynı anda
 * güncelleniyor.
 */

// Ana ekrandaki "Mesai Ekle" widget'ını, uygulama içinden tema değiştiğinde
// anında yeniden çizdirmek için native köprü (bkz. android/.../WidgetUpdatePlugin.kt).
const notifyWidgetThemeChanged = () => {
  if (Capacitor.getPlatform() !== 'android') return;
  WidgetUpdate.refresh().catch((error) => {
    console.error('Widget yenileme hatası:', error);
  });
};

// Yazı boyutu ölçekleri: <html> kök font-size'ını değiştirir. Uygulama genelinde
// yazı tipi boyutları rem birimiyle tanımlandığı için kök boyut değiştiğinde TÜM
// metinler orantılı olarak büyür/küçülür.
export const FONT_SCALE_PERCENT: Record<FontScale, number> = {
  small: 87.5,
  medium: 100,
  large: 112.5,
  xlarge: 125,
};

const STORAGE_KEYS = {
  theme: 'theme',
  uiTheme: 'uiTheme',
  legacyWin95: 'win95Enabled',
  win95Font: 'win95Font',
  fontScale: 'fontScale',
} as const;

const isUiTheme = (value: string | null): value is UiTheme =>
  value === 'modern' || value === 'win11' || value === 'win95';

const readLocal = (key: string): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const readTheme = (): Theme => {
  const saved = readLocal(STORAGE_KEYS.theme);
  if (saved === 'light' || saved === 'dark') return saved;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
};

const readUiTheme = (): UiTheme => {
  const saved = readLocal(STORAGE_KEYS.uiTheme);
  if (isUiTheme(saved)) return saved;
  // Eski sürümden gelen tek boolean'ı yeni modele taşı.
  // Kayıt YOKSA (yeni kurulum) varsayılan görünüm Windows 11'dir.
  const legacy = readLocal(STORAGE_KEYS.legacyWin95);
  if (legacy === 'true') return 'win95';
  if (legacy === 'false') return 'modern';
  return 'win11';
};

const readWin95Font = (): Win95Font =>
  readLocal(STORAGE_KEYS.win95Font) === 'system' ? 'system' : 'pixel';

const readFontScale = (): FontScale => {
  const saved = readLocal(STORAGE_KEYS.fontScale);
  return saved === 'small' || saved === 'medium' || saved === 'large' || saved === 'xlarge'
    ? saved
    : 'medium';
};

interface ThemeState {
  theme: Theme;
  uiTheme: UiTheme;
  win95Font: Win95Font;
  fontScale: FontScale;
}

let state: ThemeState = {
  theme: readTheme(),
  uiTheme: readUiTheme(),
  win95Font: readWin95Font(),
  fontScale: readFontScale(),
};

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => state;

const getMetaThemeColor = () => {
  if (state.uiTheme === 'win95') return '#008080';
  if (state.uiTheme === 'win11') return state.theme === 'dark' ? '#202020' : '#0067C0';
  return state.theme === 'dark' ? '#000000' : '#3B82F6';
};

let appliedOnce = false;

const applyDomTheme = () => {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  const isWin95 = state.uiTheme === 'win95';
  const isWin11 = state.uiTheme === 'win11';

  // Win95 her zaman klasik/açık renklerle görünür; kullanıcının koyu mod
  // tercihi state'te korunur ve Win95'ten çıkınca yeniden uygulanır.
  root.classList.toggle('dark', state.theme === 'dark' && !isWin95);
  root.classList.toggle('win95-mode', isWin95);
  root.classList.toggle('win11-mode', isWin11);
  root.classList.toggle('win95-font-system', state.win95Font === 'system');
  root.dataset.uiTheme = state.uiTheme;

  // Win95 görünümü seçildiyse React95 JS+CSS paketini önden indir (bkz.
  // loadWin95Bundle). Bu paket ana bundle'a girmediği için, ilk kez Win95'e
  // geçen kullanıcıda "stiller geliyor" boşluğu olmasın diye burada başlatılır.
  if (isWin95) void loadWin95Bundle();

  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getMetaThemeColor());
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', isWin95 ? 'light' : state.theme);
};

const persist = () => {
  try {
    window.localStorage.setItem(STORAGE_KEYS.theme, state.theme);
    window.localStorage.setItem(STORAGE_KEYS.uiTheme, state.uiTheme);
    window.localStorage.setItem(STORAGE_KEYS.legacyWin95, String(state.uiTheme === 'win95'));
    window.localStorage.setItem(STORAGE_KEYS.win95Font, state.win95Font);
    window.localStorage.setItem(STORAGE_KEYS.fontScale, state.fontScale);
  } catch {
    // localStorage kapalı/private mod olabilir; Preferences yine çalışır.
  }

  void storage.set(STORAGE_KEYS.theme, state.theme).catch((error) => {
    console.error('Tema kaydetme hatası:', error);
  });
  void storage.set(STORAGE_KEYS.uiTheme, state.uiTheme).catch((error) => {
    console.error('Görünüm kaydetme hatası:', error);
  });
  void storage.set(STORAGE_KEYS.legacyWin95, String(state.uiTheme === 'win95')).catch((error) => {
    console.error('Win95 modu kaydetme hatası:', error);
  });
  void storage.set(STORAGE_KEYS.win95Font, state.win95Font).catch((error) => {
    console.error('Font tercihi kaydetme hatası:', error);
  });
  void storage.set(STORAGE_KEYS.fontScale, state.fontScale).catch((error) => {
    console.error('Yazı boyutu kaydetme hatası:', error);
  });
};

const updateState = (patch: Partial<ThemeState>) => {
  const previousUiTheme = state.uiTheme;
  state = { ...state, ...patch };

  applyDomTheme();
  listeners.forEach((listener) => listener());
  persist();

  if (previousUiTheme !== state.uiTheme) {
    syncAppIcon(state.uiTheme);
    notifyWidgetThemeChanged();
  }
};

const ensureInitialized = () => {
  if (appliedOnce || typeof document === 'undefined') return;
  appliedOnce = true;
  applyDomTheme();
  // Tarayıcı favicon'unu tema tercihine göre uygula (Android launcher ikonu
  // artık sabittir ve tema ile değişmez).
  syncAppIcon(state.uiTheme);
};

let preferencesHydrated = false;

const hydrateFromPreferences = async () => {
  if (preferencesHydrated) return;
  preferencesHydrated = true;

  try {
    const [savedTheme, savedUiTheme, savedLegacyWin95, savedFont, savedFontScale] = await Promise.all([
      storage.get(STORAGE_KEYS.theme),
      storage.get(STORAGE_KEYS.uiTheme),
      storage.get(STORAGE_KEYS.legacyWin95),
      storage.get(STORAGE_KEYS.win95Font),
      storage.get(STORAGE_KEYS.fontScale),
    ]);

    const patch: Partial<ThemeState> = {};

    if (savedTheme === 'light' || savedTheme === 'dark') {
      patch.theme = savedTheme;
    }

    if (isUiTheme(savedUiTheme)) {
      patch.uiTheme = savedUiTheme;
    } else if (savedLegacyWin95 === 'true') {
      patch.uiTheme = 'win95';
    } else if (savedLegacyWin95 === 'false') {
      patch.uiTheme = 'modern';
    }

    if (savedFont === 'system' || savedFont === 'pixel') {
      patch.win95Font = savedFont;
    }

    if (savedFontScale === 'small' || savedFontScale === 'medium' || savedFontScale === 'large' || savedFontScale === 'xlarge') {
      patch.fontScale = savedFontScale;
    }

    const hasChange = Object.entries(patch).some(([key, value]) => state[key as keyof ThemeState] !== value);
    if (hasChange) updateState(patch);
  } catch (error) {
    console.error('Tema yükleme hatası:', error);
  }
};

/**
 * Win95 modu: Tailwind tasarımının üzerine binen, açılıp kapanabilen
 * alternatif görünüm. Win95 açıkken her zaman klasik/açık renklerle görünür.
 * Win11 ise Tailwind içeriğini Fluent (Windows 11) kabuk ve CSS katmanıyla
 * sarar. Klasik görünümde mevcut light/dark tasarım aynen korunur.
 */
export const useTheme = () => {
  ensureInitialized();

  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    void hydrateFromPreferences();
  }, []);

  // Yazı boyutu ölçeği + dar/landscape telefonlarda ek küçültme.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const root = window.document.documentElement;
    const NARROW_VW = 700;
    const WIDE_VW = 1000;
    const MIN_LANDSCAPE_SCALE = 0.85;

    const getLandscapeScale = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const isLandscape = vw > vh;
      if (!isLandscape || vw >= WIDE_VW) return 1;
      if (vw <= NARROW_VW) return MIN_LANDSCAPE_SCALE;
      const t = (vw - NARROW_VW) / (WIDE_VW - NARROW_VW);
      return MIN_LANDSCAPE_SCALE + t * (1 - MIN_LANDSCAPE_SCALE);
    };

    const applyFontSize = () => {
      const combined = FONT_SCALE_PERCENT[snapshot.fontScale] * getLandscapeScale();
      root.style.fontSize = `${combined}%`;
    };

    applyFontSize();
    window.addEventListener('resize', applyFontSize);
    window.addEventListener('orientationchange', applyFontSize);

    return () => {
      window.removeEventListener('resize', applyFontSize);
      window.removeEventListener('orientationchange', applyFontSize);
    };
  }, [snapshot.fontScale]);

  const toggleTheme = useCallback(() => {
    updateState({ theme: state.theme === 'light' ? 'dark' : 'light' });
  }, []);

  const setThemeDirectly = useCallback((newTheme: Theme) => {
    updateState({ theme: newTheme });
  }, []);

  const setUiTheme = useCallback((newTheme: UiTheme) => {
    updateState({ uiTheme: newTheme });
  }, []);

  const cycleUiTheme = useCallback(() => {
    updateState({ uiTheme: getNextUiTheme(state.uiTheme) });
  }, []);

  const toggleWin95 = useCallback(() => {
    updateState({ uiTheme: state.uiTheme === 'win95' ? 'modern' : 'win95' });
  }, []);

  const setWin95 = useCallback((enabled: boolean) => {
    updateState({ uiTheme: enabled ? 'win95' : state.uiTheme === 'win95' ? 'modern' : state.uiTheme });
  }, []);

  const toggleWin11 = useCallback(() => {
    updateState({ uiTheme: state.uiTheme === 'win11' ? 'modern' : 'win11' });
  }, []);

  const setWin11 = useCallback((enabled: boolean) => {
    updateState({ uiTheme: enabled ? 'win11' : state.uiTheme === 'win11' ? 'modern' : state.uiTheme });
  }, []);

  const setWin95Font = useCallback((font: Win95Font) => {
    updateState({ win95Font: font });
  }, []);

  const setFontScale = useCallback((scale: FontScale) => {
    updateState({ fontScale: scale });
  }, []);

  return {
    theme: snapshot.theme,
    setTheme: setThemeDirectly,
    toggleTheme,

    uiTheme: snapshot.uiTheme,
    setUiTheme,
    cycleUiTheme,

    win95Enabled: snapshot.uiTheme === 'win95',
    toggleWin95,
    setWin95,

    win11Enabled: snapshot.uiTheme === 'win11',
    toggleWin11,
    setWin11,

    win95Font: snapshot.win95Font,
    setWin95Font,

    fontScale: snapshot.fontScale,
    setFontScale,
  };
};
