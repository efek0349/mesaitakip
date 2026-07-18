import { storage } from './storageUtils';

// rates.json — mesai-takip.github.io reposunda barındırılan, kıdem tavanı /
// vergi dilimleri / asgari ücret gibi HER YIL (genelde Ocak ve Temmuz'da)
// Resmi Gazete ile değişen rakamları içeren küçük bir feed. resmi.json /
// dini.json ile AYNI barındırma + cache deseni kullanılıyor (bkz.
// useResmiHolidays.ts, useDiniHolidays.ts).
const RATES_URL = 'https://mesaitakip.github.io/rates.json';
const CACHE_KEY = 'rates_cache';
const CACHE_TIME_KEY = 'rates_cache_time';
// Vergi dilimleri/asgari ücret holiday verisinden daha sık değişebildiği
// (yıl başı + yıl ortası zamlar) için TTL tatillerden (30 gün) daha kısa: 7 gün.
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface OfficialTaxBracket {
  /** Dilimin üst sınırı (TL). Son dilim için bu alan YOK (sınırsız). */
  limit?: number;
  /** Yüzde olarak oran (15 = %15). */
  rate: number;
}

export interface OfficialRatesData {
  version: number;
  updated: string; // YYYY-MM-DD
  minimumWageGross: number;
  severanceCeiling: number;
  /** Tam olarak 5 eleman: ilk 4'ünde `limit` dolu, son elemanda `limit` yok. */
  taxBrackets: OfficialTaxBracket[];
}

function isValidRatesData(data: any): data is OfficialRatesData {
  return (
    data &&
    typeof data.minimumWageGross === 'number' && data.minimumWageGross > 0 &&
    typeof data.severanceCeiling === 'number' && data.severanceCeiling > 0 &&
    Array.isArray(data.taxBrackets) && data.taxBrackets.length === 5 &&
    data.taxBrackets.every((b: any) => typeof b?.rate === 'number' && b.rate > 0 && b.rate < 100) &&
    data.taxBrackets.slice(0, 4).every((b: any) => typeof b?.limit === 'number' && b.limit > 0)
  );
}

/**
 * Cache'i (varsa ve tazeyse) döner; yoksa/bayatsa ağdan çeker, doğrular,
 * cache'e yazar ve döner. Ağ hatasında eski cache varsa onu (bayat da olsa)
 * kullanmaya devam eder — hiç veri yoksa null döner (çağıran taraf mevcut
 * DEFAULT_* sabitlerini kullanmaya devam eder, hiçbir şey bozulmaz).
 */
export async function getOfficialRates(): Promise<OfficialRatesData | null> {
  try {
    const cached = await storage.get(CACHE_KEY);
    const cachedTime = await storage.get(CACHE_TIME_KEY);

    if (cached && cachedTime) {
      const age = Date.now() - Number(cachedTime);
      if (age < CACHE_TTL_MS) {
        const parsed = JSON.parse(cached);
        if (isValidRatesData(parsed)) return parsed;
      }
    }

    const res = await fetch(`${RATES_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!isValidRatesData(data)) throw new Error('Geçersiz rates.json içeriği');

    await storage.set(CACHE_KEY, JSON.stringify(data));
    await storage.set(CACHE_TIME_KEY, String(Date.now()));
    return data;
  } catch (e) {
    // Ağ hatası — varsa (bayat da olsa) son bilinen cache'i kullan.
    try {
      const cached = await storage.get(CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (isValidRatesData(parsed)) return parsed;
      }
    } catch {
      // yoksay
    }
    return null;
  }
}
