import { useCallback, useSyncExternalStore } from 'react';
import {
  getAnalyticsConsentSnapshot,
  setAnalyticsConsent,
  subscribeAnalyticsConsent,
} from '../utils/analyticsConsent';

/**
 * useAnalyticsConsent — kullanım istatistikleri onayı. Durum modül seviyesinde TEK store'da
 * tutulur (useTheme ile aynı desen); Ayarlar'ın Klasik/Win11 ve Win95 sürümleri aynı kaynağı dinler.
 * Onay, Ayarlar'daki Kaydet/İptal akışından BAĞIMSIZDIR: anahtar değişince hemen uygulanır.
 */
export function useAnalyticsConsent() {
  const state = useSyncExternalStore(subscribeAnalyticsConsent, getAnalyticsConsentSnapshot, getAnalyticsConsentSnapshot);
  const setConsent = useCallback((granted: boolean) => setAnalyticsConsent(granted), []);
  return { ...state, setConsent };
}
