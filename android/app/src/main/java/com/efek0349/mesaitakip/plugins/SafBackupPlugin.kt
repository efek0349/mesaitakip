package com.efek0349.mesaitakip.plugins

import android.content.Intent
import android.net.Uri
import androidx.documentfile.provider.DocumentFile
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter

/**
 * SafBackupPlugin
 *
 * Sorun: FilePicker.pickDirectory() Android'de content://.../tree/...
 * şeklinde bir SAF (Storage Access Framework) "tree" URI'si döndürüyor.
 * Capacitor'ın @capacitor/filesystem eklentisi bu URI'lere YAZAMAZ — resmi
 * dokümantasyon bile content:// URI'leri sadece OKUMA için desteklediğini
 * söylüyor. Eski kod `folderPath + "/" + dosyaAdı` şeklinde düz string
 * birleştirmesi yapıyordu; bu geçerli bir SAF alt-belge URI'si üretmiyor,
 * bu yüzden yazma her zaman başarısız oluyordu (klasör silinmiş/taşınmış
 * olsun ya da olmasın).
 *
 * Bu eklenti, Android'in SAF içinde yeni belge oluşturmak için native
 * olarak sağladığı tek doğru yolu kullanır: DocumentFile.fromTreeUri(...) +
 * DocumentFile.createFile(...) + ContentResolver üzerinden yazma/okuma.
 */
@CapacitorPlugin(name = "SafBackup")
class SafBackupPlugin : Plugin() {

    private fun dirFromTreeUri(treeUri: String): DocumentFile? {
        return try {
            DocumentFile.fromTreeUri(context, Uri.parse(treeUri))
        } catch (e: Exception) {
            null
        }
    }

    /**
     * Klasör seçildiğinde bir kez çağrılır. Uygulama kapanıp açılsa,
     * telefon yeniden başlasa bile SAF izninin kalıcı olmasını sağlar.
     * (FilePicker.pickDirectory() bunu zaten yapıyor olabilir ama tekrar
     * çağırmak zararsızdır — emin olmak için burada da yapıyoruz.)
     */
    @PluginMethod
    fun persistPermission(call: PluginCall) {
        val treeUri = call.getString("treeUri")
        if (treeUri == null) {
            call.reject("treeUri gerekli")
            return
        }
        try {
            val uri = Uri.parse(treeUri)
            val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            context.contentResolver.takePersistableUriPermission(uri, flags)
            val ret = JSObject()
            ret.put("persisted", true)
            call.resolve(ret)
        } catch (e: Exception) {
            // Bazı cihazlarda/URI türlerinde izin zaten kalıcıdır ve bu çağrı hata verebilir. Eskiden bu durum
            // ne olursa olsun sessizce "başarılı" sayılıyordu; izin gerçekten kalıcı değilse otomatik yedekleme
            // cihaz yeniden başlayınca sessizce çalışmaz olurdu. Şimdi gerçek durumu kontrol edip bildiriyoruz.
            val uri = Uri.parse(treeUri)
            val alreadyPersisted = try {
                context.contentResolver.persistedUriPermissions.any { it.uri == uri && it.isWritePermission }
            } catch (inner: Exception) {
                false
            }
            val ret = JSObject()
            ret.put("persisted", alreadyPersisted)
            call.resolve(ret)
        }
    }

    @PluginMethod
    fun writeFile(call: PluginCall) {
        val treeUri = call.getString("treeUri")
        val fileName = call.getString("fileName")
        val data = call.getString("data")
        val mimeType = call.getString("mimeType") ?: "application/json"

        if (treeUri == null || fileName == null || data == null) {
            call.reject("treeUri, fileName ve data gerekli")
            return
        }

        try {
            val dir = dirFromTreeUri(treeUri)
            if (dir == null || !dir.exists() || !dir.isDirectory) {
                call.reject("FOLDER_UNAVAILABLE")
                return
            }

            // Eskiden aynı adlı dosya ÖNCE siliniyor, sonra yazılıyordu: yazma yarıda kalırsa (disk dolu, kablo
            // çekildi...) eski yedek gitmiş, yenisi yarım kalıyordu. Artık eski dosya, yenisi BAŞARIYLA yazılıp
            // geri okunarak doğrulanana kadar yerinde durur.
            val existing = dir.findFile(fileName)
            val targetName = if (existing != null) {
                fileName.removeSuffix(".json") + "-yeni-" + System.currentTimeMillis() + ".json"
            } else {
                fileName
            }

            val newFile = dir.createFile(mimeType, targetName)
                ?: run { call.reject("Dosya oluşturulamadı."); return }

            try {
                val out = context.contentResolver.openOutputStream(newFile.uri)
                    ?: throw java.io.IOException("Dosyaya yazma akışı açılamadı.")
                out.use { stream ->
                    OutputStreamWriter(stream, Charsets.UTF_8).use { writer -> writer.write(data) }
                }
                val readBack = context.contentResolver.openInputStream(newFile.uri)?.use { input ->
                    BufferedReader(InputStreamReader(input, Charsets.UTF_8)).readText()
                }
                if (readBack != data) throw java.io.IOException("Yazılan dosya doğrulanamadı.")
            } catch (e: Exception) {
                newFile.delete() // yarım/bozuk dosyayı geride bırakma; eski dosyaya dokunulmadı
                call.reject("Yedeklenirken hata oluştu: ${e.message}", e)
                return
            }

            // Yeni dosya doğrulandı: şimdi eskisini sil ve yeniyi istenen ada getir. Yeniden adlandırma bazı
            // sağlayıcılarda desteklenmez; olmazsa dosya "...-yeni-<zaman>.json" adıyla kalır (yine geçerli yedek).
            var finalFile = newFile
            if (existing != null) {
                existing.delete()
                if (newFile.renameTo(fileName)) finalFile = dir.findFile(fileName) ?: newFile
            }

            val ret = JSObject()
            ret.put("uri", finalFile.uri.toString())
            call.resolve(ret)
        } catch (e: Exception) {
            call.reject("Yedeklenirken hata oluştu: ${e.message}", e)
        }
    }

    @PluginMethod
    fun listFiles(call: PluginCall) {
        val treeUri = call.getString("treeUri")
        if (treeUri == null) {
            call.reject("treeUri gerekli")
            return
        }
        try {
            val dir = dirFromTreeUri(treeUri)
            if (dir == null || !dir.exists() || !dir.isDirectory) {
                call.reject("FOLDER_UNAVAILABLE")
                return
            }

            val files = JSArray()
            for (child in dir.listFiles()) {
                if (child.isFile) {
                    val item = JSObject()
                    item.put("name", child.name)
                    item.put("lastModified", child.lastModified())
                    item.put("size", child.length())
                    files.put(item)
                }
            }

            val ret = JSObject()
            ret.put("files", files)
            call.resolve(ret)
        } catch (e: Exception) {
            call.reject("Klasör listelenemedi: ${e.message}", e)
        }
    }

    @PluginMethod
    fun readFile(call: PluginCall) {
        val treeUri = call.getString("treeUri")
        val fileName = call.getString("fileName")
        if (treeUri == null || fileName == null) {
            call.reject("treeUri ve fileName gerekli")
            return
        }
        try {
            val dir = dirFromTreeUri(treeUri)
            val target = dir?.findFile(fileName)
            if (target == null || !target.exists()) {
                call.reject("Dosya bulunamadı.")
                return
            }
            val inputStream = context.contentResolver.openInputStream(target.uri)
                ?: run { call.reject("Dosya okunamadı."); return }

            val text = inputStream.use {
                BufferedReader(InputStreamReader(it, Charsets.UTF_8)).readText()
            }

            val ret = JSObject()
            ret.put("data", text)
            call.resolve(ret)
        } catch (e: Exception) {
            call.reject("Dosya okunurken hata oluştu: ${e.message}", e)
        }
    }

    @PluginMethod
    fun deleteFile(call: PluginCall) {
        val treeUri = call.getString("treeUri")
        val fileName = call.getString("fileName")
        if (treeUri == null || fileName == null) {
            call.reject("treeUri ve fileName gerekli")
            return
        }
        try {
            val dir = dirFromTreeUri(treeUri)
            val target = dir?.findFile(fileName)
            val ok = target?.delete() ?: false
            val ret = JSObject()
            ret.put("success", ok)
            call.resolve(ret)
        } catch (e: Exception) {
            call.reject("Dosya silinirken hata oluştu: ${e.message}", e)
        }
    }
}
