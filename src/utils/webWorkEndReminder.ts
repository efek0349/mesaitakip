import { SalarySettings } from '../types/overtime';
import { getEffectiveShiftTimes, isSaturdayWorkday, getDateKey, getShiftSettingsForDatePure } from './dateUtils';

/**
 * webWorkEndReminder — WorkEndReminderScheduler.kt'nin (native Android/
 * AlarmManager) TARAYICI karşılığı. Capacitor'ın WorkEndReminder plugin'i
 * sadece native Android'de çalışıyor (bkz. workEndReminder.ts); web/PWA
 * kullanıcıları için bildirim hiç kurulmuyordu. Bu dosya, Notification API +
 * setTimeout ile "en iyi çaba" (best-effort) aynı davranışı sağlıyor.
 *
 * ÖNEMLİ SINIRLAMA: Web'de gerçek bir push sunucusu olmadan, sekme/uygulama
 * tamamen kapatıldığında veya tarayıcı süreci sonlandırıldığında bu
 * zamanlayıcı çalışamaz — setTimeout, sayfa/PWA açık kaldığı sürece
 * geçerlidir (arka plan sekmesinde de dahil, ama sistem uykuya geçerse veya
 * sekme tarayıcı tarafından askıya alınırsa gecikebilir/kaçabilir). Bu
 * yüzden her `visibilitychange`/`focus` olayında zamanlayıcı "şimdi"den
 * itibaren YENİDEN hesaplanıyor; böylece uzun süre arka planda kalmış bir
 * sekme tekrar öne geldiğinde kaçırılmış bir tetikleme varsa bile bir
 * sonraki uygun günü doğru şekilde bulur.
 */

const MAX_LOOKAHEAD_DAYS = 14;
const NOTIFICATION_TAG = 'mesai-work-end-reminder';

let webTimerId: ReturnType<typeof setTimeout> | null = null;
let lastSettings: SalarySettings | null = null;
let listenersAttached = false;
// Resmi/dini tatiller + kullanıcının "izin" olarak işaretlediği günler.
// Native tarafta bu liste ReminderExclusionsPlugin üzerinden ayrı bir
// SharedPreferences kaydına gidiyordu; web'de ayrı bir "storage" katmanı
// kurmak yerine reminderExclusions.ts'in zaten hesapladığı listeyi burada
// da bellekte tutuyoruz (bkz. setWebReminderExclusions).
let excludedDates = new Set<string>();

export function setWebReminderExclusions(dates: string[]): void {
  excludedDates = new Set(dates);
  // Liste değiştiğinde (örn. yeni bir gün "izinli" işaretlendiğinde),
  // hâlihazırda kurulu zamanlayıcıyı güncel bilgiyle yeniden kur.
  if (lastSettings) scheduleWebWorkEndReminder(lastSettings);
}

export function isWebNotificationSupported(): boolean {
  return typeof window !== 'undefined' && typeof Notification !== 'undefined';
}

export function getWebNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isWebNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestWebNotificationPermission(): Promise<NotificationPermission> {
  if (!isWebNotificationSupported()) return 'denied';
  if (Notification.permission === 'granted' || Notification.permission === 'denied') {
    return Notification.permission;
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function clearWebWorkEndReminder(): void {
  if (webTimerId) {
    clearTimeout(webTimerId);
    webTimerId = null;
  }
}

function isWorkday(date: Date, settings: SalarySettings): boolean {
  const dow = date.getDay(); // 0=Pazar ... 6=Cumartesi
  if (dow === 0) return !!settings.shiftSystemEnabled && !!settings.shiftIncludesSunday;
  if (dow === 6) return isSaturdayWorkday(settings);
  return true;
}

async function fireNotification(title: string, body: string): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      // navigator.serviceWorker.ready, SW kaydı herhangi bir nedenle hiç
      // aktifleşmezse SONSUZA KADAR bekleyebilir (reject/resolve olmadan) —
      // bu durumda alttaki new Notification() fallback'ine asla düşemeyiz.
      // 2 saniyelik bir zaman aşımıyla bu riski kapatıyoruz.
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>(resolve => setTimeout(() => resolve(null), 2000))
      ]);
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(title, { body, tag: NOTIFICATION_TAG, icon: '/icon-192.png' });
        return;
      }
    }
  } catch {
    // Service worker yoksa/hazır değilse aşağıdaki doğrudan Notification'a düş
  }
  try {
    // eslint-disable-next-line no-new
    new Notification(title, { body, tag: NOTIFICATION_TAG });
  } catch {
    // Bildirim gösterilemedi (izin geri alınmış olabilir) — sessizce geç
  }
}

/**
 * Bugünden başlayarak en fazla MAX_LOOKAHEAD_DAYS gün ileriye bakıp, ilk
 * uygun (çalışma günü olan VE bildirim zamanı henüz geçmemiş) günü bulur,
 * o ana kadar bir setTimeout kurar. Tetiklendiğinde bildirimi gösterir ve
 * kendini bir sonraki gün için YENİDEN kurar — native scheduleFromPrefs'in
 * "her tetiklenişte kendini yeniden planlar" davranışının birebir aynısı.
 */
export function scheduleWebWorkEndReminder(settings: SalarySettings): void {
  clearWebWorkEndReminder();
  lastSettings = settings;
  attachLifecycleListenersOnce();

  if (!isWebNotificationSupported()) return;
  if (!settings.workEndReminderEnabled) return;
  if (Notification.permission !== 'granted') return; // izin yoksa sessizce çık

  const minutesBefore = Math.min(60, Math.max(1, settings.workEndReminderMinutesBefore ?? 5));
  const now = new Date();

  for (let i = 0; i <= MAX_LOOKAHEAD_DAYS; i++) {
    const day = new Date(now);
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() + i);

    if (!isWorkday(day, settings)) continue;
    if (excludedDates.has(getDateKey(day))) continue;

    const shiftForDate = getShiftSettingsForDatePure(day, settings);
    const { start, end } = getEffectiveShiftTimes(day, settings, shiftForDate);
    if (!start || !end) continue;

    const [startH, startM] = start.split(':').map(Number);
    const [endH, endM] = end.split(':').map(Number);
    if ([startH, startM, endH, endM].some(n => Number.isNaN(n))) continue;

    const endDate = new Date(day);
    endDate.setHours(endH, endM, 0, 0);
    // Bitiş, başlangıçtan "erken" görünüyorsa gece yarısını sarmış demektir
    // (örn. 20:05 başlayıp 06:05 biten gece vardiyası) — ertesi güne al.
    if (endH * 60 + endM <= startH * 60 + startM) {
      endDate.setDate(endDate.getDate() + 1);
    }

    const triggerDate = new Date(endDate.getTime() - minutesBefore * 60000);
    if (triggerDate.getTime() <= now.getTime()) continue; // bu günün zamanı geçmiş, sıradaki güne bak

    const delay = triggerDate.getTime() - now.getTime();
    webTimerId = setTimeout(() => {
      fireNotification(
        `Mesai bitişine ${minutesBefore} dakika kaldı`,
        `Bugünkü vardiyanız ${end} itibarıyla sona eriyor.`
      );
      // Native davranışıyla aynı: tetiklenince kendini bir sonraki gün için yeniden kurar.
      if (lastSettings) scheduleWebWorkEndReminder(lastSettings);
    }, delay);
    return;
  }
  // MAX_LOOKAHEAD_DAYS gün içinde uygun bir çalışma günü bulunamadı; alarm kurulmadı.
}

/**
 * Sekme/PWA uzun süre arka planda kaldıktan sonra öne geldiğinde (veya
 * bilgisayar uykudan uyandığında), setTimeout gecikmiş/kaçmış olabilir.
 * Bu durumda zamanlayıcıyı "şimdi"den itibaren sessizce yeniden kurarak
 * kendini toparlıyoruz. Dinleyiciler sadece bir kez eklenir.
 */
function attachLifecycleListenersOnce(): void {
  if (listenersAttached || typeof document === 'undefined') return;
  listenersAttached = true;
  const rearm = () => {
    if (document.visibilityState === 'visible' && lastSettings) {
      scheduleWebWorkEndReminder(lastSettings);
    }
  };
  document.addEventListener('visibilitychange', rearm);
  window.addEventListener('focus', rearm);
}
