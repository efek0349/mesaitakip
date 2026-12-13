package com.efek0349.mesaitakip.plugins

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.firebase.analytics.FirebaseAnalytics

/**
 * AnalyticsPlugin
 *
 * Kullanım istatistikleri (Google Analytics for Firebase) için kullanıcı onayını native SDK'ya
 * taşır. JS tarafı (bkz. src/utils/analyticsConsent.ts) her açılışta ve kullanıcı Ayarlar'daki
 * anahtarı değiştirince setEnabled()'ı çağırır.
 *
 * İLKE: varsayılan KAPALI. AndroidManifest.xml'de `firebase_analytics_collection_enabled=false`
 * olduğundan, kullanıcı izin vermeden SDK hiçbir veri toplamaz/göndermez. setEnabled(true)
 * toplamayı açar; Firebase bu tercihi uygulama yeniden başlasa da saklar, yine de JS her
 * açılışta kayıtlı onayı yeniden uygular (tek doğruluk kaynağı: kullanıcının kayıtlı onayı).
 *
 * Mesai, izin, maaş vb. kullanıcı girdileri analitiğe GÖNDERİLMEZ: hiçbir yerde özel olay
 * (logEvent), kullanıcı özelliği veya kimlik atanmıyor; yalnızca SDK'nın standart otomatik
 * olayları (ilk açılış, oturum, ekran, cihaz/uygulama sürümü) toplanır.
 *
 * google-services.json yoksa SDK başlatılamaz; bu durumda hata fırlatmak yerine JS'e
 * `available=false` döner ve ayarlardaki anahtar gizlenir.
 */
@CapacitorPlugin(name = "NativeAnalytics")
class AnalyticsPlugin : Plugin() {

    @PluginMethod
    fun setEnabled(call: PluginCall) {
        val enabled = call.getBoolean("enabled", false) ?: false
        val result = JSObject()
        try {
            val analytics = FirebaseAnalytics.getInstance(context)
            analytics.setAnalyticsCollectionEnabled(enabled)
            if (!enabled) {
                // Onay geri alındı: cihazdaki analitik verisini ve uygulama örneği kimliğini sıfırla.
                analytics.resetAnalyticsData()
            }
            result.put("available", true)
            result.put("enabled", enabled)
        } catch (e: Exception) {
            // google-services.json eksik / Firebase başlatılamadı: analitik bu derlemede yok.
            result.put("available", false)
            result.put("enabled", false)
        }
        call.resolve(result)
    }
}
