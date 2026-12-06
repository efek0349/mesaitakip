package com.efek0349.mesaitakip.backup

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/**
 * Otomatik yedekleme başarısız olduğunda kullanıcıya bildirim gösterir.
 *
 * Arka plan işi (NativeBackupWorker) uygulama kapalıyken çalışır; eskiden klasör erişilemezse hiçbir şey
 * göstermeden "başarılı" dönüyordu ve kullanıcı yedeklerin durduğunu fark etmiyordu. Bildirim günde en fazla
 * BİR kez gösterilir (worker günlük çalıştığı için her gün aynı uyarıyla rahatsız etmemek için).
 * Bildirim izni yoksa (Android 13+) sessizce atlanır; ana ekrandaki "son yedekleme" uyarısı yine görünür.
 */
object BackupNotifier {
    private const val CHANNEL_ID = "mesai_backup_alerts"
    private const val NOTIFICATION_ID = 7421
    private const val STATE_PREFS = "mesai_backup_state"
    private const val LAST_NOTICE_KEY = "last_problem_notice_ms"
    private const val MIN_INTERVAL_MS = 24L * 60 * 60 * 1000

    fun notifyProblem(context: Context, title: String, text: String) {
        try {
            val state = context.getSharedPreferences(STATE_PREFS, Context.MODE_PRIVATE)
            val now = System.currentTimeMillis()
            if (now - state.getLong(LAST_NOTICE_KEY, 0L) < MIN_INTERVAL_MS) return

            val manager = NotificationManagerCompat.from(context)
            if (!manager.areNotificationsEnabled()) return

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val channel = NotificationChannel(CHANNEL_ID, "Yedekleme uyarıları", NotificationManager.IMPORTANCE_DEFAULT)
                channel.description = "Otomatik yedekleme yapılamadığında bilgi verir"
                val system = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                system.createNotificationChannel(channel)
            }

            val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
            val contentIntent = launchIntent?.let {
                PendingIntent.getActivity(
                    context,
                    0,
                    it,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
            }

            val builder = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_sys_warning)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(NotificationCompat.BigTextStyle().bigText(text))
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            if (contentIntent != null) builder.setContentIntent(contentIntent)

            manager.notify(NOTIFICATION_ID, builder.build())
            state.edit().putLong(LAST_NOTICE_KEY, now).apply()
        } catch (e: SecurityException) {
            // Bildirim izni yok: sessizce vazgeç.
        } catch (e: Exception) {
            // Bildirim hiçbir zaman yedekleme işini bozmamalı.
        }
    }
}
