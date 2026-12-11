package com.efek0349.mesaitakip.reminders

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.efek0349.mesaitakip.widget.MesaiWidgetProvider

/**
 * AlarmManager alarmları şu durumlarda SİLİNİR ya da kayar; hatırlatıcılar hâlâ
 * açıksa kayıtlı ayarlara (SalaryReminderScheduler / WorkEndReminderScheduler
 * prefs) bakıp alarmları kullanıcı uygulamayı açmadan sessizce yeniden kurarız:
 *
 * - BOOT_COMPLETED: cihaz yeniden başladığında.
 * - MY_PACKAGE_REPLACED: uygulama güncellendiğinde (güncelleme alarmları siler;
 *   bu olmadan kullanıcı uygulamayı açana kadar hiçbir hatırlatma gelmez).
 * - TIME_SET / TIMEZONE_CHANGED: saat veya saat dilimi değiştiğinde (tetik anı kayar).
 * - SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED: "Alarmlar ve Hatırlatıcılar" izni
 *   verildiğinde/geri alındığında (verilince alarmlar inexact'ten exact'e yükseltilir;
 *   geri alınınca sistem exact alarmları siler).
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_MY_PACKAGE_REPLACED,
            Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_TIMEZONE_CHANGED,
            ACTION_EXACT_ALARM_PERMISSION_STATE_CHANGED -> reschedule(context)
        }
    }

    // Biri başarısız olursa diğeri yine de kurulsun.
    private fun reschedule(context: Context) {
        try { SalaryReminderScheduler.scheduleFromPrefs(context) } catch (e: Exception) { /* yut */ }
        try { WorkEndReminderScheduler.scheduleFromPrefs(context) } catch (e: Exception) { /* yut */ }
        try { MesaiWidgetProvider.scheduleMidnightRefresh(context) } catch (e: Exception) { /* yut */ }
    }

    private companion object {
        // AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED (API 31+)
        const val ACTION_EXACT_ALARM_PERMISSION_STATE_CHANGED =
            "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED"
    }
}
