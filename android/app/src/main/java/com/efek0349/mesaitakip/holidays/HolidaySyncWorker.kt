package com.efek0349.mesaitakip.holidays

import android.content.Context
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * HolidaySyncWorker
 *
 * ÖNCEDEN: Resmi/dini tatil verisi (resmi.json / dini.json) sadece
 * uygulama AÇILDIĞINDA, JS tarafında (useResmiHolidays.ts /
 * useDiniHolidays.ts) 30 günlük bir cache kontrolüyle güncelleniyordu.
 * Kullanıcı uygulamayı haftalarca açmazsa (özellikle widget'tan mesai
 * girmeye devam ederken) tatil verisi bayatlayabiliyordu.
 *
 * BU WORKER: JS tarafındakiyle BİREBİR AYNI cache formatını/anahtarlarını
 * kullanarak (bkz. CapacitorStorage → resmi_holidays_cache / dini_holidays_cache
 * + *_cache_time), uygulama kapalıyken de periyodik olarak tazeler. JS
 * tarafı bu cache'i açıldığında zaten okuyor — burada yazdığımız veriyi
 * JS'in kendi fetch mantığıyla TAMAMEN AYNI şekilde bulup kullanacak,
 * JS tarafında hiçbir değişiklik gerekmiyor.
 *
 * ÖNEMLİ: JS tarafındaki (useResmiHolidays.ts / useDiniHolidays.ts) URL,
 * cache anahtarı veya TTL değişirse bu dosya da GÜNCELLENMELİDİR —
 * MonthlyStatsCalculator.kt / ShiftCalculator.kt ile aynı ilke.
 */
class HolidaySyncWorker(appContext: Context, params: WorkerParameters) : Worker(appContext, params) {

    override fun doWork(): Result {
        val prefs = applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        // Bir feed başarısız olsa bile diğerini denemeye devam et; ikisi de
        // başarısız olsa bile periyodik iş zaten birkaç gün sonra tekrar
        // çalışacağından burada agresif "retry" politikasına gerek yok.
        syncFeed(prefs, RESMI_URL, RESMI_CACHE_KEY, RESMI_CACHE_TIME_KEY)
        syncFeed(prefs, DINI_URL, DINI_CACHE_KEY, DINI_CACHE_TIME_KEY)
        return Result.success()
    }

    private fun syncFeed(prefs: android.content.SharedPreferences, url: String, cacheKey: String, cacheTimeKey: String) {
        try {
            val cachedTime = prefs.getString(cacheTimeKey, null)?.toLongOrNull()
            if (cachedTime != null && System.currentTimeMillis() - cachedTime < CACHE_TTL_MS) {
                return // Hâlâ taze, JS'in yaptığı TTL kontrolüyle aynı mantık.
            }

            val connection = URL("$url?t=${System.currentTimeMillis()}").openConnection() as HttpURLConnection
            connection.connectTimeout = 8000
            connection.readTimeout = 8000
            connection.requestMethod = "GET"

            if (connection.responseCode != 200) {
                connection.disconnect()
                return
            }

            val body = connection.inputStream.bufferedReader().use { it.readText() }
            connection.disconnect()

            // JS tarafındaki validateHoliday ile aynı temel doğrulama:
            // en azından "holidays" alanı bir dizi olmalı, boş olmamalı.
            val json = JSONObject(body)
            val holidays = json.optJSONArray("holidays")
            if (holidays == null || holidays.length() == 0) return

            prefs.edit()
                .putString(cacheKey, body)
                .putString(cacheTimeKey, System.currentTimeMillis().toString())
                .apply()
        } catch (e: Exception) {
            // Ağ hatası / geçersiz JSON / timeout — sessizce geç, JS
            // tarafındaki eski cache (varsa) veya yerleşik fallback veriler
            // kullanılmaya devam eder.
        }
    }

    companion object {
        private const val PREFS_NAME = "CapacitorStorage"
        private const val RESMI_URL = "https://mesaitakip.github.io/resmi.json"
        private const val DINI_URL = "https://mesaitakip.github.io/dini.json"
        private const val RESMI_CACHE_KEY = "resmi_holidays_cache"
        private const val RESMI_CACHE_TIME_KEY = "resmi_holidays_cache_time"
        private const val DINI_CACHE_KEY = "dini_holidays_cache"
        private const val DINI_CACHE_TIME_KEY = "dini_holidays_cache_time"
        private const val CACHE_TTL_MS = 30L * 24 * 60 * 60 * 1000 // 30 gün — JS ile aynı
    }
}
