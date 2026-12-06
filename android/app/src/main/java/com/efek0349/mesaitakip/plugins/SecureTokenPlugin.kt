package com.efek0349.mesaitakip.plugins

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Google Drive token'larını (access / refresh / PKCE doğrulayıcı) güvenle saklar.
 *
 * - Değerler Android Keystore'da duran, dışarı çıkarılamayan AES-256-GCM anahtarıyla şifrelenir.
 * - Şifreli değerler ayrı bir SharedPreferences dosyasına (mesai_secure_tokens.xml) yazılır. Bu dosya
 *   res/xml/data_extraction_rules.xml ve backup_rules.xml ile Android yedeklemesinden HARİÇ tutulur.
 *   (Keystore anahtarı zaten yedeklenmez; dosya başka cihaza taşınsa bile çözülemezdi.)
 * - Çözülemeyen kayıt (anahtar kaybı vb.) sessizce silinir ve "yok" döner; kullanıcı Drive'a yeniden
 *   bağlanır, başka bir şey bozulmaz.
 *
 * JS tarafı: src/utils/secureTokenStore.ts (eklenti hata verirse Capacitor Preferences'a düşer).
 */
@CapacitorPlugin(name = "SecureTokens")
class SecureTokenPlugin : Plugin() {

    @PluginMethod
    fun get(call: PluginCall) {
        val key = call.getString("key")
        if (key.isNullOrEmpty()) {
            call.reject("key gerekli")
            return
        }
        try {
            val stored = prefs().getString(key, null)
            var value: String? = null
            if (stored != null) {
                value = decrypt(stored)
                if (value == null) prefs().edit().remove(key).apply() // çözülemeyen kayıt: temizle
            }
            val result = JSObject()
            result.put("value", value)
            call.resolve(result)
        } catch (e: Exception) {
            call.reject("Okunamadı", e)
        }
    }

    @PluginMethod
    fun set(call: PluginCall) {
        val key = call.getString("key")
        val value = call.getString("value")
        if (key.isNullOrEmpty() || value == null) {
            call.reject("key ve value gerekli")
            return
        }
        try {
            prefs().edit().putString(key, encrypt(value)).apply()
            call.resolve()
        } catch (e: Exception) {
            call.reject("Yazılamadı", e)
        }
    }

    @PluginMethod
    fun remove(call: PluginCall) {
        val key = call.getString("key")
        if (key.isNullOrEmpty()) {
            call.reject("key gerekli")
            return
        }
        try {
            prefs().edit().remove(key).apply()
            call.resolve()
        } catch (e: Exception) {
            call.reject("Silinemedi", e)
        }
    }

    private fun prefs(): SharedPreferences =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private fun secretKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE)
        keyStore.load(null)
        val existing = keyStore.getKey(KEY_ALIAS, null)
        if (existing is SecretKey) return existing

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        generator.init(
            KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return generator.generateKey()
    }

    /** Biçim: base64(iv) + ":" + base64(şifreli metin + GCM etiketi). IV'yi Keystore üretir. */
    private fun encrypt(plain: String): String {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, secretKey())
        val iv = cipher.iv
        val encrypted = cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
        return Base64.encodeToString(iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(encrypted, Base64.NO_WRAP)
    }

    private fun decrypt(stored: String): String? {
        return try {
            val parts = stored.split(":")
            if (parts.size != 2) {
                null
            } else {
                val iv = Base64.decode(parts[0], Base64.NO_WRAP)
                val encrypted = Base64.decode(parts[1], Base64.NO_WRAP)
                val cipher = Cipher.getInstance(TRANSFORMATION)
                cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(128, iv))
                String(cipher.doFinal(encrypted), Charsets.UTF_8)
            }
        } catch (e: Exception) {
            null
        }
    }

    private companion object {
        const val PREFS_NAME = "mesai_secure_tokens"
        const val ANDROID_KEYSTORE = "AndroidKeyStore"
        const val KEY_ALIAS = "mesai_secure_tokens_key_v1"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
    }
}
