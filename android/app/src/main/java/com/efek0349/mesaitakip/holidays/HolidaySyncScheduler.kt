package com.efek0349.mesaitakip.holidays

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

/**
 * HolidaySyncScheduler
 *
 * Kullanıcıya açık bir ayar sunulmuyor (tatil verisinin güncel tutulması
 * "sessiz" bir arka plan işi, tıpkı yerel otomatik yedekleme gibi) —
 * bu yüzden AutoBackupScheduler'ın aksine JS'ten bir plugin çağrısı
 * beklemiyoruz. Uygulama her açıldığında MainActivity.onCreate() içinden
 * ensureScheduled() çağrılır; KEEP politikası sayesinde bu çağrı ucuz ve
 * idempotent'tir (zaten kuruluysa hiçbir şey değişmez).
 */
object HolidaySyncScheduler {
    private const val UNIQUE_WORK_NAME = "mesai_holiday_sync"

    // ÖNEMLİ: MainActivity.java bir JAVA dosyası. Kotlin object'lerinin
    // metotları Kotlin'den çağrılırken derleyici otomatik "INSTANCE" sugar'ı
    // ekler, ama Java bunu yapmaz — @JvmStatic OLMADAN Java tarafında
    // "HolidaySyncScheduler.INSTANCE.ensureScheduled(...)" yazmak gerekirdi.
    // @JvmStatic ile gerçek bir static metot üretiliyor, Java'dan doğrudan
    // "HolidaySyncScheduler.ensureScheduled(this)" şeklinde çağrılabiliyor.
    @JvmStatic
    fun ensureScheduled(context: Context) {
        val request = PeriodicWorkRequestBuilder<HolidaySyncWorker>(3, TimeUnit.DAYS)
            .setConstraints(
                // Sadece internet varken çalışsın; pil kısıtı koymuyoruz,
                // indirilen veri birkaç KB seviyesinde.
                Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
            )
            .build()

        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            UNIQUE_WORK_NAME,
            ExistingPeriodicWorkPolicy.KEEP,
            request
        )
    }
}
