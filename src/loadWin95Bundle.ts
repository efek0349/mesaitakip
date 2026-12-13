/**
 * Win95 (React95) JS + CSS paketini TALEP ÜZERİNE yükler.
 *
 * Vite bu `import()`'ları ayrı chunk'lara böler; varsayılan görünüm (Windows 11
 * / Klasik) kullanan kişiler bu chunk'ları hiç indirmez. Tema Win95'e geçince
 * (veya açılışta Win95 kayıtlıysa) burada ÖNCEDEN indirilir ki ekranın
 * görünmesiyle stillerin gelmesi arasında gözle görülür bir gecikme olmasın.
 *
 * `export const loadWin95Bundle` bir Promise döndürür; tekrar çağrılırsa aynı
 * Promise'i paylaşır (idempotent).
 */
let started: Promise<unknown> | null = null;

export function loadWin95Bundle(): Promise<unknown> {
  if (!started) {
    started = Promise.all([
      import('./components/win95/Win95App'),
      import('./components/win95/Win95Splash'),
      // Calendar/MonthlyStats/Toast, Win95 varyantlarını lazy import eder;
      // bunları da önden ısıtıyoruz ki Win95 ilk çiziminde Suspense beklemesin.
      import('./components/win95/CalendarWin95'),
      import('./components/win95/MonthlyStatsWin95'),
      import('./components/win95/YearlyStatsWin95'),
      import('./components/win95/ToastWin95'),
    ]).catch((error) => {
      // Yükleme başarısız olsa bile uygulama çalışmaya devam etsin; lazy
      // import'lar render sırasında yeniden denenecek.
      console.error('Win95 paketi ön yüklenemedi:', error);
      started = null;
    });
  }
  return started as Promise<unknown>;
}
