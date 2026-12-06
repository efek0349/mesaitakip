package com.efek0349.mesaitakip.backup

import android.content.Context
import android.net.Uri
import androidx.documentfile.provider.DocumentFile
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.io.OutputStreamWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * NativeBackupWorker
 *
 * "Otomatik Yedekleme" ayarı JS/React tarafında bir efekt olarak çalışıyordu
 * — yani sadece UYGULAMA AÇIKKEN tetikleniyordu. Kullanıcı haftalarca
 * uygulamayı hiç açmazsa (özellikle widget'tan mesai eklemeye devam ederken)
 * hem hiç yedek alınmıyor hem de widget kuyruğundaki veriler kalıcı hale
 * gelmiyordu.
 *
 * Bu worker, WorkManager ile PERİYODİK olarak (uygulama kapalıyken de)
 * çalışır ve iki işi birden yapar:
 * 1) Widget'ın "quick-widget-pending" kuyruğunu gerçek `mesai-data-*`
 *    verisine işler (bkz. useOvertimeData.ts → processPendingWidgetEntries
 *    ile BİREBİR aynı birleştirme mantığı).
 * 2) Tüm mesai verisi + ayarları toplayıp kullanıcının seçtiği SAF
 *    klasörüne JSON yedek dosyası yazar (SafBackupPlugin.writeFile ile
 *    AYNI native DocumentFile mekanizması, ama JS/WebView'e ihtiyaç
 *    duymadan).
 *
 * ÖNEMLİ: JS tarafındaki mantık (useOvertimeData.ts, folderBackupUtils.ts)
 * değişirse bu dosya da GÜNCELLENMELİDİR, aksi halde iki taraf birbirinden
 * sapar — MonthlyStatsCalculator.kt / ShiftCalculator.kt ile aynı ilke.
 */
class NativeBackupWorker(appContext: Context, params: WorkerParameters) : Worker(appContext, params) {

    /** performBackup'ın sonucu: "yedek gerekmedi" ile "yedek klasörüne ulaşılamadı" artık AYRI. */
    enum class BackupResult { SKIPPED, DONE, FOLDER_UNAVAILABLE }

    override fun doWork(): Result {
        return try {
            when (performBackup(applicationContext)) {
                BackupResult.FOLDER_UNAVAILABLE -> {
                    // Klasör silinmiş ya da izin geri alınmış: tekrar denemek işe yaramaz, kullanıcının klasörü
                    // yeniden seçmesi gerekir. Eskiden bu durum SESSİZCE "başarılı" sayılıyordu.
                    BackupNotifier.notifyProblem(
                        applicationContext,
                        "Otomatik yedekleme yapılamadı",
                        "Yedek klasörüne erişilemiyor. Veri Yedekle bölümünden klasörü yeniden seçin."
                    )
                    Result.success()
                }
                else -> Result.success()
            }
        } catch (e: Exception) {
            // Geçici bir hata olabilir (disk meşgul vb.): WorkManager'ın backoff politikasıyla tekrar denesin.
            // Birkaç denemeden sonra da sürüyorsa kullanıcı habersiz kalmasın.
            if (runAttemptCount >= MAX_SILENT_ATTEMPTS) {
                BackupNotifier.notifyProblem(
                    applicationContext,
                    "Otomatik yedekleme yapılamadı",
                    "Yedek dosyası yazılamadı. Cihazda boş yer ve yedek klasörü erişimini kontrol edin."
                )
            }
            Result.retry()
        }
    }

    companion object {
        private const val PREFS_NAME = "CapacitorStorage"
        private const val SETTINGS_KEY = "mesai-salary-settings"
        private const val FOLDER_PATH_KEY = "local_backup_folder_path"
        private const val PENDING_KEY = "quick-widget-pending"
        private const val DATA_PREFIX = "mesai-data-"
        private const val MAX_BACKUPS_TO_KEEP = 10
        private const val MAX_SILENT_ATTEMPTS = 3

        /**
         * Otomatik yedeklerin dosya adı ön eki. Temizlik YALNIZCA bu ön ekli dosyaları siler; kullanıcının
         * manuel aldığı yedekler ("backup_YYYY-...json") aynı klasörde olsa bile silinmez.
         */
        private const val AUTO_BACKUP_PREFIX = "backup_auto_"

        fun performBackup(context: Context): BackupResult {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

            val settingsRaw = prefs.getString(SETTINGS_KEY, null) ?: return BackupResult.SKIPPED
            val settings = JSONObject(settingsRaw)

            if (!settings.optBoolean("autoBackupEnabled", false)) return BackupResult.SKIPPED

            val folderPath = prefs.getString(FOLDER_PATH_KEY, null) ?: return BackupResult.SKIPPED

            // Periyot kontrolü ARTIK asıl karar mercii: WorkManager her gün çalışır (bkz. NativeBackupScheduler),
            // bu kontrol yedeğin gerçekten gerekip gerekmediğine bakar. Eskiden WorkManager periyodu (7/30 gün)
            // ile bu kontrol üst üste biniyordu: bir çalışma gecikirse sonraki tetik sınırın altında kalıp
            // atlanıyor ve yedek aralığı uzuyordu. %90 tolerans: haftalık yedek ~6,3 günü dolduran ilk günlük
            // çalışmada alınır.
            val period = settings.optString("autoBackupPeriod", "weekly")
            val dayLimit = when (period) {
                "daily" -> 1.0
                "monthly" -> 30.0
                else -> 7.0
            }
            val lastBackupStr = settings.optString("lastBackupDate", "")
            if (lastBackupStr.isNotEmpty()) {
                val lastBackupTime = parseIso(lastBackupStr)
                if (lastBackupTime != null) {
                    val diffDays = (System.currentTimeMillis() - lastBackupTime) / (1000.0 * 60 * 60 * 24)
                    if (diffDays < dayLimit * 0.9) return BackupResult.SKIPPED
                }
            }

            val dir = resolveWritableFolder(context, folderPath) ?: return BackupResult.FOLDER_UNAVAILABLE

            // 1) Widget kuyruğunu gerçek aylık veriye işle (JS açmasa bile).
            mergePendingWidgetQueue(prefs)

            // 2) Tüm mesai verisini topla.
            val overtime = JSONObject()
            val allKeys = prefs.all.keys.filter { it.startsWith(DATA_PREFIX) }
            for (key in allKeys) {
                val monthKey = key.removePrefix(DATA_PREFIX)
                val raw = prefs.getString(key, null) ?: continue
                try {
                    overtime.put(monthKey, JSONArray(raw))
                } catch (e: Exception) {
                    // Bozuk bir ay verisi tüm yedeklemeyi engellemesin, atla.
                }
            }

            val exportJson = JSONObject().apply {
                put("version", 2)
                put("overtime", overtime)
                put("settings", settings)
            }

            // 3) Dosyayı klasöre yaz. Eskiden önce aynı adlı dosya SİLİNİYOR, sonra yazılıyordu: yazma yarıda
            // kalırsa eski yedek gitmiş, yenisi yarım kalıyordu. Artık: saniye çözünürlüklü benzersiz ad
            // (mevcut dosyaya dokunmaz), yazdıktan sonra GERİ OKUYUP doğrula, bozuksa yeni dosyayı sil.
            val fileName = generateBackupFileName()
            val payload = exportJson.toString()
            val newFile = dir.createFile("application/json", fileName)
                ?: throw IOException("Yedek dosyası oluşturulamadı")
            try {
                val stream = context.contentResolver.openOutputStream(newFile.uri)
                    ?: throw IOException("Yedek dosyası yazılamadı")
                stream.use { OutputStreamWriter(it, Charsets.UTF_8).use { writer -> writer.write(payload) } }
                verifyBackupFile(context, newFile, overtime.length())
            } catch (e: Exception) {
                newFile.delete() // yarım/bozuk dosyayı geride bırakma (eski yedeklere hiç dokunulmadı)
                throw e
            }

            // 4) lastBackupDate'i güncelle. ÖNEMLİ: yedek dosyası yazılırken kullanıcı bir ayar
            // değiştirmiş olabilir (örn. avans eklemek; avanslar ayarların içinde tutulur).
            // En baştaki kopyayı geri yazmak o değişikliği SESSİZCE ezerdi; bu yüzden yazmadan
            // hemen önce EN GÜNCEL ayarları yeniden okuyup yalnızca bu alanı değiştiriyoruz.
            val latestRaw = prefs.getString(SETTINGS_KEY, null)
            val latestSettings = try {
                if (latestRaw != null) JSONObject(latestRaw) else settings
            } catch (e: Exception) {
                settings
            }
            latestSettings.put("lastBackupDate", isoNow())
            prefs.edit().putString(SETTINGS_KEY, latestSettings.toString()).apply()

            // 5) Eski OTOMATİK yedekleri temizle (son MAX_BACKUPS_TO_KEEP tanesini tut).
            cleanupOldBackups(dir)
            return BackupResult.DONE
        }

        /**
         * Seçili klasörü döndürür; silinmiş, izin geri alınmış veya yazılamıyorsa null.
         * (İzin geri alınınca DocumentFile çağrıları SecurityException fırlatabilir.)
         */
        private fun resolveWritableFolder(context: Context, folderPath: String): DocumentFile? {
            return try {
                val dir = DocumentFile.fromTreeUri(context, Uri.parse(folderPath))
                if (dir != null && dir.exists() && dir.isDirectory && dir.canWrite()) dir else null
            } catch (e: SecurityException) {
                null
            }
        }

        /** Yazılan dosyayı geri okur: geçerli JSON mu, sürüm ve ay sayısı beklenenle aynı mı? */
        private fun verifyBackupFile(context: Context, file: DocumentFile, expectedMonths: Int) {
            val text = context.contentResolver.openInputStream(file.uri)?.use { input ->
                input.readBytes().toString(Charsets.UTF_8)
            } ?: throw IOException("Yedek dosyası geri okunamadı")
            val parsed = JSONObject(text) // bozuksa JSONException fırlatır
            if (parsed.optInt("version", 0) != 2) throw IOException("Yedek doğrulaması başarısız: sürüm")
            val months = parsed.optJSONObject("overtime")?.length() ?: -1
            if (months != expectedMonths) throw IOException("Yedek doğrulaması başarısız: ay sayısı")
        }

        /**
         * useOvertimeData.ts → processPendingWidgetEntries ile BİREBİR aynı
         * birleştirme mantığı: tarih+tür eşleşirse değiştir, yoksa ekle;
         * saat/dakika ikisi de 0 (veya delete bayraklı) ise sil.
         */
        private fun mergePendingWidgetQueue(prefs: android.content.SharedPreferences) {
            val raw = prefs.getString(PENDING_KEY, null) ?: return
            val pending = try { JSONArray(raw) } catch (e: Exception) { return }
            if (pending.length() == 0) {
                prefs.edit().remove(PENDING_KEY).apply()
                return
            }

            val editor = prefs.edit()
            // Aynı ay içinde birden fazla pending kayıt olabileceğinden,
            // her ay için güncel listeyi bellekte tutup en sonda tek
            // seferde yazıyoruz.
            val monthCache = mutableMapOf<String, MutableList<JSONObject>>()

            fun currentMonthList(monthKey: String): MutableList<JSONObject> {
                return monthCache.getOrPut(monthKey) {
                    val existingRaw = prefs.getString("$DATA_PREFIX$monthKey", null)
                    val list = mutableListOf<JSONObject>()
                    if (existingRaw != null) {
                        val arr = JSONArray(existingRaw)
                        for (i in 0 until arr.length()) list.add(arr.getJSONObject(i))
                    }
                    list
                }
            }

            for (i in 0 until pending.length()) {
                val p = pending.optJSONObject(i) ?: continue
                val date = p.optString("date", "")
                if (date.isEmpty() || date.length < 7) continue
                val hours = p.optDouble("hours", 0.0)
                val minutes = p.optDouble("minutes", 0.0)
                val monthKey = date.substring(0, 7)
                val list = currentMonthList(monthKey)

                val isDelete = p.optBoolean("delete", false) || (hours == 0.0 && minutes == 0.0)
                if (isDelete) {
                    list.removeAll { it.optString("date") == date && it.optString("type") == "overtime" }
                    continue
                }

                val newEntry = JSONObject().apply {
                    put("id", "widget-$date-${System.currentTimeMillis()}-${(1000..9999).random()}")
                    put("date", date)
                    put("hours", hours)
                    put("minutes", minutes)
                    put("type", "overtime")
                    put("isFullDay", false)
                    put("isPaid", false)
                    put("deductFromOvertime", false)
                }

                val existingIndex = list.indexOfFirst { it.optString("date") == date && it.optString("type") == "overtime" }
                if (existingIndex >= 0) list[existingIndex] = newEntry else list.add(newEntry)
            }

            monthCache.forEach { (monthKey, list) ->
                list.sortBy { it.optString("date") }
                val arr = JSONArray()
                list.forEach { arr.put(it) }
                editor.putString("$DATA_PREFIX$monthKey", arr.toString())
            }
            editor.remove(PENDING_KEY)
            editor.apply()
        }

        private fun cleanupOldBackups(dir: DocumentFile) {
            val backups = dir.listFiles()
                .filter { it.name?.startsWith(AUTO_BACKUP_PREFIX) == true && it.name?.endsWith(".json") == true }
                .sortedByDescending { it.name } // ISO zaman damgalı isimler string olarak da kronolojik sıralanır
            if (backups.size > MAX_BACKUPS_TO_KEEP) {
                backups.drop(MAX_BACKUPS_TO_KEEP).forEach { it.delete() }
            }
        }

        private fun generateBackupFileName(): String {
            // "backup_auto_2026-11-20T12-34-56.json": otomatik yedekler manuel yedeklerden (JS: "backup_YYYY-MM-DDTHH-mm.json")
            // ayırt edilir, saniye çözünürlüğü aynı dakikadaki çakışmayı önler. ISO sıralı olduğu için isme göre kronolojik.
            val iso = isoNow() // 2026-11-20T12:34:56.789Z
            return AUTO_BACKUP_PREFIX + iso.substring(0, 19).replace(":", "-") + ".json"
        }

        private fun isoNow(): String {
            val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            sdf.timeZone = java.util.TimeZone.getTimeZone("UTC")
            return sdf.format(Date())
        }

        private fun parseIso(iso: String): Long? {
            return try {
                val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
                sdf.timeZone = java.util.TimeZone.getTimeZone("UTC")
                sdf.parse(iso)?.time
            } catch (e: Exception) {
                try {
                    // Milisaniyesiz ISO formatına da tolerans göster.
                    val sdf2 = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
                    sdf2.timeZone = java.util.TimeZone.getTimeZone("UTC")
                    sdf2.parse(iso)?.time
                } catch (e2: Exception) {
                    null
                }
            }
        }
    }
}
