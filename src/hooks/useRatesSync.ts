import { useEffect, useRef, useState } from 'react';
import { getOfficialRates, OfficialRatesData } from '../utils/ratesSync';
import { SalarySettings } from '../types/overtime';

/**
 * useRatesSync
 *
 * App.tsx'te BİR KEZ çağrılır (App açıldığında). `settings.useOfficialRates`
 * false DEĞİLSE (varsayılan: açık), rates.json'dan (7 günlük cache ile)
 * kıdem tavanı / vergi dilimleri / asgari ücreti çeker ve ayarlara YAZAR —
 * kullanıcı hiçbir şey yapmadan güncel kalır.
 *
 * `useOfficialRates` false ise (kullanıcı Ayarlar'dan elle düzenlemeyi
 * seçtiyse) bu hook HİÇBİR ŞEYE dokunmaz — kullanıcının girdiği değerler
 * korunur.
 */
export function useRatesSync(
  settings: SalarySettings,
  updateSettings: (updater: SalarySettings | ((prev: SalarySettings) => SalarySettings)) => void,
  isLoaded: boolean
) {
  const [lastFetched, setLastFetched] = useState<OfficialRatesData | null>(null);
  const ranOnce = useRef(false);

  useEffect(() => {
    // Ayarlar henüz storage'dan yüklenmeden çalışırsa `useOfficialRates`
    // henüz doğru değerde olmayabilir — yüklenmeyi bekle.
    if (!isLoaded || ranOnce.current) return;
    ranOnce.current = true;

    // Eski (bu alan eklenmeden önce kaydedilmiş) kullanıcılarda alan
    // tanımsız olabilir — tanımsızsa "açık" say (varsayılan davranış).
    if (settings.useOfficialRates === false) return;

    getOfficialRates().then((rates) => {
      if (!rates) return;
      setLastFetched(rates);

      updateSettings((prev) => {
        // Kullanıcı bu sırada (hook fetch'i beklerken) ayarı kapatmışsa
        // yine de saygı göster.
        if (prev.useOfficialRates === false) return prev;

        const [b1, b2, b3, b4, b5] = rates.taxBrackets;
        return {
          ...prev,
          minimumWageGross: rates.minimumWageGross,
          severanceCeiling: rates.severanceCeiling,
          taxBracket1Limit: b1.limit, taxBracket1Rate: b1.rate,
          taxBracket2Limit: b2.limit, taxBracket2Rate: b2.rate,
          taxBracket3Limit: b3.limit, taxBracket3Rate: b3.rate,
          taxBracket4Limit: b4.limit, taxBracket4Rate: b4.rate,
          taxBracket5Rate: b5.rate,
          ratesLastUpdated: rates.updated,
        };
      });
    });
  }, [isLoaded, settings.useOfficialRates, updateSettings]);

  return { lastFetched };
}
