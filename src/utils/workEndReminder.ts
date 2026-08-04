import { registerPlugin, Capacitor } from '@capacitor/core';
import { SalarySettings } from '../types/overtime';
import { scheduleWebWorkEndReminder } from './webWorkEndReminder';

// WorkEndReminder — native köprü (bkz. android/.../plugins/WorkEndReminderPlugin.kt).
//
// Maaş günü hatırlatıcısından FARKLI olarak burada JS sadece "açık/kapalı"
// ve "kaç dakika önce" bilgisini gönderiyor — hangi günün hangi vardiya
// olduğunu ve o vardiyanın bitiş saatini native taraf KENDİSİ hesaplıyor
// (bkz. ShiftCalculator.kt, dateUtils.ts'teki getShiftType/getEffectiveShiftTimes
// ile birebir aynı mantığın Kotlin karşılığı). Böylece her gün/hafta
// vardiya değiştiğinde JS'in tekrar tekrar çağrılmasına gerek kalmadan,
// native taraf her tetiklenişte "bugünkü" doğru bitiş saatini okuyup bir
// sonraki günü kendi kendine planlıyor.
export interface WorkEndReminderPlugin {
  configure(options: {
    enabled: boolean;
    minutesBefore: number;
  }): Promise<{ scheduled: boolean; nextTrigger?: string }>;
}

export const WorkEndReminder = registerPlugin<WorkEndReminderPlugin>('WorkEndReminder');

export async function syncWorkEndReminder(settings: SalarySettings): Promise<void> {
  const enabled = settings.workEndReminderEnabled === true;
  const minutesBefore = Math.min(60, Math.max(1, settings.workEndReminderMinutesBefore ?? 5));

  // Android'de native AlarmManager tabanlı plugin var — orada her zaman onu kullan.
  if (Capacitor.getPlatform() === 'android') {
    try {
      await WorkEndReminder.configure({ enabled, minutesBefore });
    } catch (e) {
      // Plugin bulunamadıysa sessizce geç.
    }
    return;
  }

  // Web/PWA (Chrome dahil, mobil veya masaüstü): native plugin karşılığı yok.
  // Notification API + setTimeout tabanlı "en iyi çaba" zamanlayıcıya düş
  // (bkz. webWorkEndReminder.ts). Bunun için tarayıcı bildirim izni ayrıca
  // verilmiş olmalı — izin yoksa scheduleWebWorkEndReminder sessizce çıkar.
  //
  // NOT: enabled=false olsa bile scheduleWebWorkEndReminder ÇAĞRILIYOR
  // (sadece clearWebWorkEndReminder değil). Fonksiyon içeride zamanlayıcıyı
  // zaten temizleyip erken çıkıyor — ama aynı zamanda modül içindeki
  // "lastSettings" referansını da güncel tutuyor. Bunu atlarsak, kullanıcı
  // hatırlatıcıyı kapatıp kaydettikten SONRA sekmeye tekrar odaklanınca
  // (visibilitychange/focus), eski "lastSettings" hâlâ enabled=true
  // gösterdiği için hatırlatıcı sessizce yeniden kurulurdu — kapalıyken
  // bildirim gelen bir hataya yol açardı.
  try {
    scheduleWebWorkEndReminder(settings);
  } catch (e) {
    // Web önizlemesinde veya Notification API desteklenmiyorsa sessizce geç.
  }
}
