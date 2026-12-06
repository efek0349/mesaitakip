package com.efek0349.mesaitakip.reminders

import android.app.AlarmManager
import android.app.PendingIntent
import android.os.Build

/**
 * ExactAlarmHelper
 *
 * Daha önce SalaryReminderScheduler.kt ve WorkEndReminderScheduler.kt'de
 * neredeyse birebir aynı şekilde tekrarlanan "exact alarm izni var mı,
 * varsa setExactAndAllowWhileIdle, yoksa (sistemin uygun gördüğü zamana
 * kadar gecikebilecek) inexact set()'e düş" mantığı buraya taşındı — iki
 * dosyadan biri güncellenip diğerinin unutulması riskini ortadan kaldırır.
 */
object ExactAlarmHelper {

    /** SCHEDULE_EXACT_ALARM izni (Android 12 öncesinde her zaman true). */
    fun canScheduleExact(alarmManager: AlarmManager): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager.canScheduleExactAlarms()

    /**
     * İzin varsa Doze'da bile tam zamanında tetiklenen exact alarm kurar;
     * yoksa sistemin uygun gördüğü zamana bırakılan inexact alarm'a düşer
     * (bu durumda birkaç dakikaya kadar gecikme normaldir — kullanıcı
     * Ayarlar ekranındaki "Alarmlar ve Hatırlatıcılar" uyarısından haberdar
     * edilir, bkz. ReminderPermissionsPlugin.kt).
     */
    fun schedule(alarmManager: AlarmManager, triggerAtMillis: Long, pendingIntent: PendingIntent) {
        if (canScheduleExact(alarmManager)) {
            try {
                alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent)
                return
            } catch (e: SecurityException) {
                // İzin, canScheduleExactAlarms() kontrolü ile çağrı arasında geri alınmış olabilir.
                // Alarm HİÇ kurulmamış olmasın: izin gerektirmeyen inexact alarm'a düş.
            }
        }
        alarmManager.set(AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent)
    }
}
